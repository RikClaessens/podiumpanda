import { runInNewContext } from "node:vm";
import { App } from "aws-cdk-lib";
import { Template, Match } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { DomainCertificateStack } from "./domain";
import { FeedbackIdentityStack } from "./feedback";
import { PodiumPandaStack } from "./stack";

describe("serverless deployment", () => {
  it("provisions isolated account resources without changing shared-link routes", () => {
    const app = new App();
    const env = { account: "123456789012", region: "eu-west-1" };
    const identity = new FeedbackIdentityStack(app, "Feedback", { env });
    const stack = new PodiumPandaStack(app, "Test", { stage: "dev", env });
    Template.fromStack(identity).hasResourceProperties("AWS::SES::EmailIdentity", {
      EmailIdentity: "podiumpanda.com",
    });
    const identityTemplate = Template.fromStack(identity);
    identityTemplate.resourceCountIs("AWS::Route53::RecordSet", 3);
    identityTemplate.hasResourceProperties("AWS::Route53::RecordSet", {
      HostedZoneName: "podiumpanda.com.",
      Type: "CNAME",
      TTL: "300",
      Name: Match.anyValue(),
      ResourceRecords: [Match.anyValue()],
    });
    const template = Template.fromStack(stack);
    template.hasResource("AWS::Cognito::UserPool", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        UsernameAttributes: ["email"],
        AutoVerifiedAttributes: ["email"],
        AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
        EmailConfiguration: Match.objectLike({ EmailSendingAccount: "DEVELOPER" }),
        LambdaConfig: { CustomMessage: Match.anyValue() },
      }),
    });
    template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      GenerateSecret: false,
      PreventUserExistenceErrors: "ENABLED",
    });
    template.hasResourceProperties("AWS::Lambda::Permission", {
      Action: "lambda:InvokeFunction",
      Principal: "cognito-idp.amazonaws.com",
      SourceArn: Match.anyValue(),
    });
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        BucketName: "podiumpanda-drafts-dev-123456789012-eu-west-1",
        VersioningConfiguration: { Status: "Enabled" },
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        BucketEncryption: Match.anyValue(),
        CorsConfiguration: {
          CorsRules: [
            Match.objectLike({
              AllowedHeaders: ["content-type"],
              AllowedMethods: ["GET", "POST"],
              AllowedOrigins: [Match.anyValue(), "http://localhost:3000"],
            }),
          ],
        },
        LifecycleConfiguration: {
          Rules: [
            Match.objectLike({
              Prefix: "staged/",
              ExpirationInDays: 1,
              NoncurrentVersionExpiration: { NoncurrentDays: 1 },
            }),
          ],
        },
      }),
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "ANY /api/{proxy+}",
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: ["s3:GetObject", "s3:PutObject"],
            Resource: "arn:aws:s3:::podiumpanda-drafts-dev-123456789012-eu-west-1/staged/*",
          }),
        ]),
      },
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: ["s3:GetObject", "s3:PutObject"],
            Resource: "arn:aws:s3:::podiumpanda-drafts-dev-123456789012-eu-west-1/drafts/*",
          }),
        ]),
      },
    });
    const policies = JSON.stringify(
      template.findResources("AWS::CloudFront::ResponseHeadersPolicy"),
    );
    expect(policies).toContain(
      "https://podiumpanda-drafts-dev-123456789012-eu-west-1.s3.eu-west-1.amazonaws.com",
    );
  });

  it("only enables account self-registration when explicitly requested", () => {
    const app = new App();
    const stack = new PodiumPandaStack(app, "Test", {
      stage: "dev",
      accountsEnabled: true,
      accountDevOrigin: "https://example.cloudfront.net",
      env: { account: "123456789012", region: "eu-west-1" },
    });

    Template.fromStack(stack).hasResourceProperties("AWS::Cognito::UserPool", {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: false },
    });
  });

  it("requires a deployed origin when enabling account registration in dev", () => {
    const app = new App();
    expect(
      () =>
        new PodiumPandaStack(app, "Test", {
          stage: "dev",
          accountsEnabled: true,
          env: { account: "123456789012", region: "eu-west-1" },
        }),
    ).toThrow("accountDevOrigin must be configured");
  });

  it("restricts development account origins to explicitly configured HTTPS origins", () => {
    const app = new App();
    const env = { account: "123456789012", region: "eu-west-1" };
    const stack = new PodiumPandaStack(app, "Origin", {
      stage: "dev",
      env,
      accountDevOrigin: "https://example.cloudfront.net",
    });
    Template.fromStack(stack).hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: Match.objectLike({
          ACCOUNT_ALLOWED_ORIGINS: "http://localhost:3000,https://example.cloudfront.net",
        }),
      },
    });
    expect(
      () =>
        new PodiumPandaStack(app, "BadOrigin", {
          stage: "dev",
          env,
          accountDevOrigin: "http://example.cloudfront.net",
        }),
    ).toThrow("exact HTTPS origin");
  });

  it("verifies the feedback address in SES and lets only the backend send from it, throttled", () => {
    const app = new App();
    const env = { account: "123456789012", region: "eu-west-1" };
    const identity = new FeedbackIdentityStack(app, "Feedback", { env });
    const stack = new PodiumPandaStack(app, "Test", { stage: "dev", env });
    Template.fromStack(identity).hasResourceProperties("AWS::SES::EmailIdentity", {
      EmailIdentity: "hello@huskey.nl",
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs26.x",
      Environment: {
        Variables: Match.objectLike({
          FEEDBACK_EMAIL: "hello@huskey.nl",
          ACCOUNT_ALLOWED_ORIGINS: "http://localhost:3000",
        }),
      },
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: "ses:SendEmail",
            Resource: "arn:aws:ses:eu-west-1:123456789012:identity/hello@huskey.nl",
          }),
        ]),
      },
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", { RouteKey: "POST /api/feedback" });
    template.resourceCountIs("AWS::SQS::Queue", 2);
    template.hasResourceProperties("AWS::SQS::Queue", {
      VisibilityTimeout: 5400,
      RedrivePolicy: Match.objectLike({
        maxReceiveCount: 5,
        deadLetterTargetArn: Match.anyValue(),
      }),
    });
    template.hasResourceProperties("AWS::Lambda::Function", {
      Timeout: 900,
      Environment: {
        Variables: Match.objectLike({
          TABLE_NAME: Match.anyValue(),
          DRAFT_BUCKET: "podiumpanda-drafts-dev-123456789012-eu-west-1",
          USER_POOL_ID: Match.anyValue(),
        }),
      },
    });
    template.hasResourceProperties("AWS::Lambda::EventSourceMapping", {
      BatchSize: 1,
      FunctionResponseTypes: ["ReportBatchItemFailures"],
      EventSourceArn: Match.anyValue(),
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([
              "dynamodb:GetItem",
              "dynamodb:Query",
              "dynamodb:UpdateItem",
              "dynamodb:BatchWriteItem",
              "dynamodb:TransactWriteItems",
            ]),
            Condition: {
              "ForAllValues:StringLike": {
                "dynamodb:LeadingKeys": ["ACCOUNT#*", "SESSION#*", "DELETION#*"],
              },
            },
          }),
        ]),
      },
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Stage", {
      RouteSettings: Match.objectLike({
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
        "GET /api/me/drafts/{kind}": { ThrottlingBurstLimit: 50, ThrottlingRateLimit: 10 },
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
      }),
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/anonymous/owners",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/me/import",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/me/deletion",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "GET /api/account-deletions/{jobId}",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/account-deletions/{jobId}/retry",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/me/drafts/{kind}/staging",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "GET /api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/anonymous/owners/{ownerId}/drafts/{kind}/staging/{stagingId}/commit",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /api/auth/password-reset/confirm",
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: "cognito-idp:AdminGetUser",
            Resource: { "Fn::GetAtt": [Match.stringLikeRegexp("Accounts"), "Arn"] },
          }),
        ]),
      },
    });
  });
  it("keeps S3 private, retains recoverable data and isolates uncached authenticated backend requests", () => {
    const app = new App();
    const stack = new PodiumPandaStack(app, "Test", {
      stage: "dev",
      env: { account: "123456789012", region: "eu-west-1" },
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    template.hasResource("AWS::DynamoDB::Table", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        PointInTimeRecoverySpecification: {
          PointInTimeRecoveryEnabled: true,
          RecoveryPeriodInDays: 7,
        },
      }),
    });
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        Aliases: Match.absent(),
        CacheBehaviors: Match.arrayWith([
          Match.objectLike({
            PathPattern: "/api/*",
            CachePolicyId: "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
            OriginRequestPolicyId: "b689b0a8-53d0-40ab-baf2-68738e2966ac",
          }),
          Match.objectLike({ PathPattern: "/player/youtube.html" }),
        ]),
      }),
    });
    const functions = Object.values(template.findResources("AWS::CloudFront::Function"));
    expect(functions).toHaveLength(1);
    const handler: (event: { request: { uri: string } }) => { uri: string } = runInNewContext(
      `${functions[0].Properties.FunctionCode}; handler`,
    );
    for (const uri of [
      "/",
      "/g/example",
      "/g/example.with.dot",
      "/c/example",
      "/apps/metronome",
      "/apps/metronome/",
      "/new-page",
      "/future/nested/page",
      "/section.with.dot/page",
    ]) {
      expect(handler({ request: { uri } }).uri).toBe("/_shell.html");
    }
    for (const uri of [
      "/api/groups",
      "/api",
      "/assets/app.js",
      "/assets/missing",
      "/player/youtube.html",
      "/player/missing",
      "/podiumpanda.svg",
      "/apps/metronome.js",
    ]) {
      expect(handler({ request: { uri } }).uri).toBe(uri);
    }
    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          ContentSecurityPolicy: {
            ContentSecurityPolicy: Match.stringLikeRegexp(
              "frame-src 'self' https://www\\.youtube-nocookie\\.com https://open\\.spotify\\.com;",
            ),
            Override: true,
          },
        }),
      }),
    });
    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          FrameOptions: { FrameOption: "SAMEORIGIN", Override: true },
          ContentSecurityPolicy: Match.objectLike({
            ContentSecurityPolicy: Match.stringLikeRegexp("frame-ancestors 'self'"),
          }),
        }),
      }),
    });
    template.hasResourceProperties("AWS::IAM::Role", {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: "sts:AssumeRoleWithWebIdentity",
            Condition: {
              StringEquals: {
                "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
                "token.actions.githubusercontent.com:sub":
                  "repo:RikClaessens@1387393/podiumpanda@1471985508:environment:dev",
              },
            },
          }),
        ]),
      }),
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Stage", {
      RouteSettings: {
        "POST /api/concerts": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/groups": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
      },
    });
    const creationRoute = Object.keys(
      template.findResources("AWS::ApiGatewayV2::Route", {
        Properties: { RouteKey: "POST /api/concerts" },
      }),
    )[0];
    template.hasResource("AWS::ApiGatewayV2::Stage", {
      DependsOn: Match.arrayWith([creationRoute]),
    });
    expect(template.findResources("AWS::ECS::Service")).toEqual({});
  });

  it("uses a DNS-validated us-east-1 certificate and Route 53 aliases only for production", () => {
    const account = "123456789012";
    const hostedZoneId = "Z123456789EXAMPLE";
    const app = new App({
      context: {
        [`hosted-zone:account=${account}:domainName=podiumpanda.com:privateZone=false:region=us-east-1`]:
          { Id: hostedZoneId, Name: "podiumpanda.com." },
      },
    });
    const certificate = new DomainCertificateStack(app, "Certificate", {
      env: { account, region: "us-east-1" },
      crossRegionReferences: true,
    });
    const stack = new PodiumPandaStack(app, "Prod", {
      stage: "prod",
      env: { account, region: "eu-west-1" },
      crossRegionReferences: true,
      domain: { hostedZoneId: certificate.hostedZoneId, certificate: certificate.certificate },
    });
    const cert = Template.fromStack(certificate);
    const prod = Template.fromStack(stack);
    prod.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: Match.objectLike({ ACCOUNT_ALLOWED_ORIGINS: "https://podiumpanda.com" }),
      },
    });
    prod.hasResourceProperties("AWS::S3::Bucket", {
      BucketName: "podiumpanda-drafts-prod-123456789012-eu-west-1",
      CorsConfiguration: {
        CorsRules: [
          Match.objectLike({
            AllowedOrigins: ["https://podiumpanda.com"],
          }),
        ],
      },
    });
    expect(cert.findResources("AWS::Route53::HostedZone")).toEqual({});
    expect(prod.findResources("AWS::Route53::HostedZone")).toEqual({});
    cert.hasResourceProperties("AWS::CertificateManager::Certificate", {
      DomainName: "podiumpanda.com",
      ValidationMethod: "DNS",
      DomainValidationOptions: [{ DomainName: "podiumpanda.com", HostedZoneId: hostedZoneId }],
    });
    prod.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        Aliases: ["podiumpanda.com"],
        ViewerCertificate: Match.objectLike({ AcmCertificateArn: Match.anyValue() }),
      }),
    });
    for (const type of ["A", "AAAA"]) {
      prod.hasResourceProperties("AWS::Route53::RecordSet", {
        Name: "podiumpanda.com.",
        HostedZoneId: hostedZoneId,
        Type: type,
        AliasTarget: Match.objectLike({
          DNSName: Match.anyValue(),
          HostedZoneId: Match.anyValue(),
        }),
      });
    }
    prod.hasOutput("Url", { Value: "https://podiumpanda.com" });
    expect(JSON.stringify(prod.toJSON().Mappings)).toContain("Z2FDTNDATAQYW2");
    const policies = JSON.stringify(prod.findResources("AWS::IAM::Policy"));
    expect(policies).toContain("cdk-hnb659fds-deploy-role-123456789012-us-east-1");
    expect(policies).toContain("cdk-hnb659fds-lookup-role-123456789012-us-east-1");
    expect(policies).toContain("cdk-hnb659fds-file-publishing-role-123456789012-eu-west-1");
    prod.hasResourceProperties("AWS::IAM::Role", {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Condition: {
              StringEquals: {
                "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
                "token.actions.githubusercontent.com:sub":
                  "repo:RikClaessens@1387393/podiumpanda@1471985508:environment:prod",
              },
            },
          }),
        ]),
      }),
    });
    expect(() => new PodiumPandaStack(app, "Invalid", { stage: "prod" })).toThrow(
      "The production stage requires a domain",
    );
  });

  it("requests a public hosted-zone lookup in the certificate region", () => {
    const app = new App();
    new DomainCertificateStack(app, "Certificate", {
      env: { account: "123456789012", region: "us-east-1" },
    });
    expect(app.synth().manifest.missing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "hosted-zone",
          props: expect.objectContaining({
            domainName: "podiumpanda.com",
            privateZone: false,
            account: "123456789012",
            region: "us-east-1",
          }),
        }),
      ]),
    );
  });
});
