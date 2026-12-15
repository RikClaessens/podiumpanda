import { App } from "aws-cdk-lib";
import { DomainCertificateStack } from "./domain.ts";
import { FeedbackIdentityStack } from "./feedback.ts";
import { PodiumPandaStack } from "./stack.ts";

const app = new App();
const stage: unknown = app.node.tryGetContext("stage");
if (stage !== "dev" && stage !== "prod") throw new Error("stage must be dev or prod.");
const accountsEnabled: unknown = app.node.tryGetContext("accountsEnabled");
if (accountsEnabled !== undefined && accountsEnabled !== "true" && accountsEnabled !== "false") {
  throw new Error("accountsEnabled must be true or false.");
}
const accountDevOrigin: unknown = app.node.tryGetContext("accountDevOrigin");
if (accountDevOrigin !== undefined && typeof accountDevOrigin !== "string") {
  throw new Error("accountDevOrigin must be a string.");
}
const account = process.env.CDK_DEFAULT_ACCOUNT;
const domain =
  stage === "prod"
    ? new DomainCertificateStack(app, "PodiumPanda-Certificate", {
        env: { account, region: "us-east-1" },
        crossRegionReferences: true,
      })
    : undefined;
const feedback = new FeedbackIdentityStack(app, "PodiumPanda-Feedback", {
  env: { account, region: "eu-west-1" },
});
const main = new PodiumPandaStack(app, `PodiumPanda-${stage}`, {
  stage,
  accountsEnabled: accountsEnabled === "true",
  accountDevOrigin,
  env: { account, region: "eu-west-1" },
  crossRegionReferences: stage === "prod",
  domain: domain && { hostedZoneId: domain.hostedZoneId, certificate: domain.certificate },
});
main.addStackDependency(feedback);
