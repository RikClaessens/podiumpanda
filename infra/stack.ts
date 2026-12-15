import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Stack, CfnOutput, Duration, RemovalPolicy, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as apigateway from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as deployment from "aws-cdk-lib/aws-s3-deployment";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import { productionDomain } from "./domain.ts";
import { accountEmailDomain, feedbackEmail } from "./feedback.ts";

export class PodiumPandaStack extends Stack {
  constructor(
    scope: Construct,
    id: string,
    props: StackProps & {
      stage: "dev" | "prod";
      domain?: { hostedZoneId: string; certificate: acm.ICertificate };
      accountsEnabled?: boolean;
      accountDevOrigin?: string;
    },
  ) {
    super(scope, id, props);
    if ((props.stage === "prod") !== !!props.domain) {
      throw new Error("The production stage requires a domain; development must not use it.");
    }
    if (props.stage === "dev" && props.accountsEnabled && !props.accountDevOrigin) {
      throw new Error(
        "accountDevOrigin must be configured when enabling dev account registration.",
      );
    }
    if (props.accountDevOrigin) {
      const origin = new URL(props.accountDevOrigin);
      if (
        props.stage !== "dev" ||
        origin.protocol !== "https:" ||
        origin.origin !== props.accountDevOrigin
      )
        throw new Error("The development account origin must be an exact HTTPS origin.");
    }
    const table = new dynamodb.Table(this, "Concerts", {
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: true,
        recoveryPeriodInDays: 7,
      },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const bucket = new s3.Bucket(this, "Frontend", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const accountEmail = new NodejsFunction(this, "AccountEmail", {
      entry: resolve("backend/account-email.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      bundling: { minify: true, sourceMap: true, externalModules: [], forceDockerBundling: false },
      logGroup: new logs.LogGroup(this, "AccountEmailLogs", {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    const userPool = new cognito.UserPool(this, "Accounts", {
      selfSignUpEnabled: props.accountsEnabled ?? false,
      signInAliases: { email: true },
      autoVerify: { email: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      email: cognito.UserPoolEmail.withSES({
        fromEmail: `hello@${accountEmailDomain}`,
        fromName: "PodiumPanda",
        sesVerifiedDomain: accountEmailDomain,
      }),
      lambdaTriggers: { customMessage: accountEmail },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const userPoolClient = userPool.addClient("AppClient", {
      generateSecret: false,
      authFlows: { userPassword: true },
      preventUserExistenceErrors: true,
      disableOAuth: true,
    });
    const draftBucketName = `podiumpanda-drafts-${props.stage}-${this.account}-${this.region}`;
    const deletionDeadLetterQueue = new sqs.Queue(this, "AccountDeletionDeadLetterQueue", {
      retentionPeriod: Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });
    const deletionQueue = new sqs.Queue(this, "AccountDeletionQueue", {
      retentionPeriod: Duration.days(14),
      visibilityTimeout: Duration.minutes(90),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      deadLetterQueue: { queue: deletionDeadLetterQueue, maxReceiveCount: 5 },
    });
    const backend = new NodejsFunction(this, "Backend", {
      entry: resolve("backend/handler.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(20),
      environment: {
        TABLE_NAME: table.tableName,
        FEEDBACK_EMAIL: feedbackEmail,
        STAGE: props.stage,
        USER_POOL_ID: userPool.userPoolId,
        USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
        DRAFT_BUCKET: draftBucketName,
        ACCOUNT_DELETION_QUEUE_URL: deletionQueue.queueUrl,
        ACCOUNT_ALLOWED_ORIGINS:
          props.stage === "prod"
            ? `https://${productionDomain}`
            : [
                "http://localhost:3000",
                ...(props.accountDevOrigin ? [props.accountDevOrigin] : []),
              ].join(","),
      },
      bundling: { minify: true, sourceMap: true, externalModules: [], forceDockerBundling: false },
      logGroup: new logs.LogGroup(this, "BackendLogs", {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    const deletionWorker = new NodejsFunction(this, "AccountDeletionWorker", {
      entry: resolve("backend/account-deletion.ts"),
      handler: "deletionWorker",
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.minutes(15),
      environment: {
        TABLE_NAME: table.tableName,
        DRAFT_BUCKET: draftBucketName,
        USER_POOL_ID: userPool.userPoolId,
      },
      bundling: { minify: true, sourceMap: true, externalModules: [], forceDockerBundling: false },
      logGroup: new logs.LogGroup(this, "AccountDeletionWorkerLogs", {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    table.grantReadWriteData(backend);
    backend.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:AdminGetUser"],
        resources: [userPool.userPoolArn],
      }),
    );
    deletionQueue.grantSendMessages(backend);
    deletionQueue.grantConsumeMessages(deletionWorker);
    deletionWorker.addEventSource(
      new lambdaEventSources.SqsEventSource(deletionQueue, {
        batchSize: 1,
        reportBatchItemFailures: true,
      }),
    );
    deletionWorker.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "dynamodb:GetItem",
          "dynamodb:Query",
          "dynamodb:UpdateItem",
          "dynamodb:BatchWriteItem",
          "dynamodb:TransactWriteItems",
        ],
        resources: [table.tableArn],
        conditions: {
          "ForAllValues:StringLike": {
            "dynamodb:LeadingKeys": ["ACCOUNT#*", "SESSION#*", "DELETION#*"],
          },
        },
      }),
    );
    deletionWorker.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:ListBucketVersions"],
        resources: [`arn:aws:s3:::${draftBucketName}`],
        conditions: {
          StringLike: { "s3:prefix": ["staged/account/*", "drafts/account/*"] },
        },
      }),
    );
    deletionWorker.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:DeleteObjectVersion"],
        resources: [
          `arn:aws:s3:::${draftBucketName}/staged/account/*`,
          `arn:aws:s3:::${draftBucketName}/drafts/account/*`,
        ],
      }),
    );
    deletionWorker.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:AdminGetUser", "cognito-idp:AdminDeleteUser"],
        resources: [userPool.userPoolArn],
      }),
    );
    backend.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ses:SendEmail"],
        resources: [`arn:aws:ses:${this.region}:${this.account}:identity/${feedbackEmail}`],
      }),
    );
    backend.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject", "s3:PutObject"],
        resources: [`arn:aws:s3:::${draftBucketName}/staged/*`],
      }),
    );
    backend.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject", "s3:PutObject"],
        resources: [`arn:aws:s3:::${draftBucketName}/drafts/*`],
      }),
    );
    const api = new apigateway.HttpApi(this, "Api");
    const creationRoutes = api.addRoutes({
      path: "/api/concerts",
      methods: [apigateway.HttpMethod.POST],
      integration: new HttpLambdaIntegration("CreateConcertIntegration", backend),
    });
    const groupCreationRoutes = api.addRoutes({
      path: "/api/groups",
      methods: [apigateway.HttpMethod.POST],
      integration: new HttpLambdaIntegration("CreateGroupIntegration", backend),
    });
    const feedbackRoutes = api.addRoutes({
      path: "/api/feedback",
      methods: [apigateway.HttpMethod.POST],
      integration: new HttpLambdaIntegration("FeedbackIntegration", backend),
    });
    const authRoutes = [
      "register",
      "confirm",
      "resend",
      "sign-in",
      "sign-out",
      "password-reset",
      "password-reset/confirm",
    ].flatMap((action) =>
      api.addRoutes({
        path: `/api/auth/${action}`,
        methods: [apigateway.HttpMethod.POST],
        integration: new HttpLambdaIntegration(`Auth${action}Integration`, backend),
      }),
    );
    const anonymousOwnerRoutes = api.addRoutes({
      path: "/api/anonymous/owners",
      methods: [apigateway.HttpMethod.POST],
      integration: new HttpLambdaIntegration("AnonymousOwnerIntegration", backend),
    });
    const draftRoutes = [
      ["/api/account-deletions/{jobId}/retry", apigateway.HttpMethod.POST, "AccountDeletionRetry"],
      ["/api/me/deletion", apigateway.HttpMethod.POST, "AccountDeletionRequest"],
      ["/api/account-deletions/{jobId}", apigateway.HttpMethod.GET, "AccountDeletionStatus"],
      ["/api/me/import", apigateway.HttpMethod.POST, "AccountImport"],
      ["/api/me/drafts/{kind}", apigateway.HttpMethod.GET, "AccountDraftRead"],
      ["/api/me/drafts/{kind}/staging", apigateway.HttpMethod.POST, "AccountDraftStage"],
      [
        "/api/me/drafts/{kind}/staging/{stagingId}",
        apigateway.HttpMethod.GET,
        "AccountDraftDownload",
      ],
      [
        "/api/me/drafts/{kind}/staging/{stagingId}/validate",
        apigateway.HttpMethod.POST,
        "AccountDraftValidate",
      ],
      [
        "/api/me/drafts/{kind}/staging/{stagingId}/commit",
        apigateway.HttpMethod.POST,
        "AccountDraftCommit",
      ],
      [
        "/api/anonymous/owners/{ownerId}/drafts/{kind}",
        apigateway.HttpMethod.GET,
        "AnonymousDraftRead",
      ],
      [
        "/api/anonymous/owners/{ownerId}/drafts/{kind}/staging",
        apigateway.HttpMethod.POST,
        "AnonymousDraftStage",
      ],
      [
        "/api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}",
        apigateway.HttpMethod.GET,
        "AnonymousDraftDownload",
      ],
      [
        "/api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}/validate",
        apigateway.HttpMethod.POST,
        "AnonymousDraftValidate",
      ],
      [
        "/api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}/commit",
        apigateway.HttpMethod.POST,
        "AnonymousDraftCommit",
      ],
    ] as const;
    const draftApiRoutes = draftRoutes.flatMap(([path, method, name]) =>
      api.addRoutes({
        path,
        methods: [method],
        integration: new HttpLambdaIntegration(`${name}Integration`, backend),
      }),
    );
    api.addRoutes({
      path: "/api/{proxy+}",
      methods: [apigateway.HttpMethod.ANY],
      integration: new HttpLambdaIntegration("ConcertIntegration", backend),
    });
    const apiStage = api.defaultStage?.node.defaultChild;
    if (apiStage instanceof apigateway.CfnStage) {
      apiStage.node.addDependency(
        ...creationRoutes,
        ...groupCreationRoutes,
        ...feedbackRoutes,
        ...authRoutes,
        ...anonymousOwnerRoutes,
        ...draftApiRoutes,
      );
      apiStage.defaultRouteSettings = { throttlingBurstLimit: 200, throttlingRateLimit: 100 };
      apiStage.routeSettings = {
        "POST /api/concerts": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/groups": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/feedback": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/auth/register": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/auth/confirm": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/auth/resend": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/auth/sign-in": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/auth/sign-out": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/auth/password-reset": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/auth/password-reset/confirm": {
          ThrottlingBurstLimit: 3,
          ThrottlingRateLimit: 1,
        },
        "POST /api/anonymous/owners": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/me/deletion": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "GET /api/account-deletions/{jobId}": {
          ThrottlingBurstLimit: 10,
          ThrottlingRateLimit: 3,
        },
        "POST /api/account-deletions/{jobId}/retry": {
          ThrottlingBurstLimit: 3,
          ThrottlingRateLimit: 1,
        },
        "POST /api/me/import": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/me/drafts/{kind}/staging": { ThrottlingBurstLimit: 20, ThrottlingRateLimit: 5 },
        "GET /api/me/drafts/{kind}": { ThrottlingBurstLimit: 50, ThrottlingRateLimit: 10 },
        "GET /api/me/drafts/{kind}/staging/{stagingId}": {
          ThrottlingBurstLimit: 50,
          ThrottlingRateLimit: 10,
        },
        "POST /api/me/drafts/{kind}/staging/{stagingId}/validate": {
          ThrottlingBurstLimit: 20,
          ThrottlingRateLimit: 5,
        },
        "POST /api/me/drafts/{kind}/staging/{stagingId}/commit": {
          ThrottlingBurstLimit: 20,
          ThrottlingRateLimit: 5,
        },
        "POST /api/anonymous/owners/{ownerId}/drafts/{kind}/staging": {
          ThrottlingBurstLimit: 3,
          ThrottlingRateLimit: 1,
        },
        "GET /api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}": {
          ThrottlingBurstLimit: 20,
          ThrottlingRateLimit: 5,
        },
        "GET /api/anonymous/owners/{ownerId}/drafts/{kind}": {
          ThrottlingBurstLimit: 20,
          ThrottlingRateLimit: 5,
        },
        "POST /api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}/validate": {
          ThrottlingBurstLimit: 3,
          ThrottlingRateLimit: 1,
        },
        "POST /api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}/commit": {
          ThrottlingBurstLimit: 3,
          ThrottlingRateLimit: 1,
        },
      };
    }
    const routeRewrite = new cloudfront.Function(this, "SpaRouting", {
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var reserved = uri === '/api' || uri.indexOf('/api/') === 0 ||
      uri === '/assets' || uri.indexOf('/assets/') === 0 ||
      uri === '/player' || uri.indexOf('/player/') === 0;
  if (!reserved && (uri.indexOf('/c/') === 0 || uri.indexOf('/g/') === 0 ||
      uri.lastIndexOf('.') < uri.lastIndexOf('/'))) {
    request.uri = '/_shell.html';
  }
  return request;
}`),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });
    const headers = new cloudfront.ResponseHeadersPolicy(this, "Headers", {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER,
          override: true,
        },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://${draftBucketName}.s3.${this.region}.amazonaws.com; font-src 'self'; frame-src 'self' https://www.youtube-nocookie.com https://open.spotify.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
          override: true,
        },
      },
      customHeadersBehavior: {
        customHeaders: [{ header: "X-Robots-Tag", value: "noindex, nofollow", override: true }],
      },
    });
    const playerHeaders = new cloudfront.ResponseHeadersPolicy(this, "PlayerHeaders", {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.SAMEORIGIN, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER,
          override: true,
        },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy:
            "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; frame-ancestors 'self'; base-uri 'none'",
          override: true,
        },
      },
    });
    const frontendOrigin = origins.S3BucketOrigin.withOriginAccessControl(bucket);
    const distribution = new cloudfront.Distribution(this, "Cdn", {
      domainNames: props.domain ? [productionDomain] : undefined,
      certificate: props.domain?.certificate,
      defaultBehavior: {
        origin: frontendOrigin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: headers,
        functionAssociations: [
          { function: routeRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
      },
      additionalBehaviors: {
        "/api/*": {
          origin: new origins.HttpOrigin(`${api.apiId}.execute-api.${this.region}.amazonaws.com`),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: headers,
        },
        "/player/youtube.html": {
          origin: frontendOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy: playerHeaders,
        },
      },
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    });
    new s3.Bucket(this, "Drafts", {
      bucketName: draftBucketName,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
      cors: [
        {
          allowedOrigins: [
            props.domain
              ? `https://${productionDomain}`
              : `https://${distribution.distributionDomainName}`,
            ...(props.stage === "dev" ? ["http://localhost:3000"] : []),
          ],
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.POST],
          allowedHeaders: ["content-type"],
          maxAge: 300,
        },
      ],
      lifecycleRules: [
        {
          prefix: "staged/",
          expiration: Duration.days(1),
          noncurrentVersionExpiration: Duration.days(1),
          abortIncompleteMultipartUploadAfter: Duration.days(1),
        },
      ],
    });
    if (props.domain) {
      const zone = route53.HostedZone.fromHostedZoneAttributes(this, "DomainZone", {
        hostedZoneId: props.domain.hostedZoneId,
        zoneName: productionDomain,
      });
      const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
      new route53.ARecord(this, "DomainA", { zone, target });
      new route53.AaaaRecord(this, "DomainAaaa", { zone, target });
    }
    const frontendPath = resolve("dist/client");
    if (!existsSync(resolve(frontendPath, "_shell.html"))) {
      throw new Error("Run pnpm build before synthesizing or deploying infrastructure.");
    }
    new deployment.BucketDeployment(this, "FrontendAssets", {
      sources: [deployment.Source.asset(frontendPath)],
      destinationBucket: bucket,
      distribution,
      distributionPaths: ["/*"],
      cacheControl: [deployment.CacheControl.fromString("public,max-age=0,must-revalidate")],
      prune: false,
    });
    const provider = iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(
      this,
      "GitHubOidc",
      `arn:aws:iam::${this.account}:oidc-provider/token.actions.githubusercontent.com`,
    );
    const deployRole = new iam.Role(this, "GitHubDeployRole", {
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": `repo:RikClaessens@1387393/podiumpanda@1471985508:environment:${props.stage}`,
        },
      }),
      maxSessionDuration: Duration.hours(1),
    });
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [
          ...[this.region, ...(props.stage === "prod" ? ["us-east-1"] : [])].flatMap((region) =>
            ["deploy", "file-publishing", "lookup"].map(
              (role) =>
                `arn:aws:iam::${this.account}:role/cdk-hnb659fds-${role}-role-${this.account}-${region}`,
            ),
          ),
        ],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["cloudformation:DescribeStacks"],
        resources: [this.region, ...(props.stage === "prod" ? ["us-east-1"] : [])].map(
          (region) => `arn:aws:cloudformation:${region}:${this.account}:stack/CDKToolkit/*`,
        ),
      }),
    );
    new CfnOutput(this, "Url", {
      value: props.domain
        ? `https://${productionDomain}`
        : `https://${distribution.distributionDomainName}`,
    });
    new CfnOutput(this, "ApiUrl", { value: api.apiEndpoint });
    new CfnOutput(this, "GitHubRoleArn", { value: deployRole.roleArn });
  }
}
