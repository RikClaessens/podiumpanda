import { Stack, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import * as ses from "aws-cdk-lib/aws-ses";

export const feedbackEmail = "hello@huskey.nl";

/**
 * SES identities are unique per account and region, so dev and prod share this stack.
 * After the first deploy, SES mails a verification link to the address that must be clicked once.
 */
export class FeedbackIdentityStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);
    new ses.EmailIdentity(this, "FeedbackIdentity", {
      identity: ses.Identity.email(feedbackEmail),
    });
  }
}
