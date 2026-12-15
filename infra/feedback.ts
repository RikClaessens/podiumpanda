import { Stack, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import * as ses from "aws-cdk-lib/aws-ses";
import * as route53 from "aws-cdk-lib/aws-route53";

export const feedbackEmail = "hello@huskey.nl";
export const accountEmailDomain = "podiumpanda.com";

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
    const identity = new ses.EmailIdentity(this, "AccountEmailIdentity", {
      identity: ses.Identity.domain(accountEmailDomain),
    });
    for (const [index, record] of identity.dkimRecords.entries()) {
      new route53.CfnRecordSet(this, `AccountEmailDkim${index + 1}`, {
        hostedZoneName: `${accountEmailDomain}.`,
        name: record.name,
        type: "CNAME",
        ttl: "300",
        resourceRecords: [record.value],
      });
    }
  }
}
