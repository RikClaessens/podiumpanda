import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
export type FeedbackInput = { message: string; name?: string; email?: string; page?: string };
export type FeedbackSender = (feedback: FeedbackInput) => Promise<void>;

export function feedbackEmail(feedback: FeedbackInput, stage = "prod") {
  const from = (feedback.name ?? feedback.email ?? "Anonymous").replace(/\s+/g, " ");
  return {
    subject: `${stage === "prod" ? "" : `[${stage}] `}PodiumPanda feedback from ${from}`,
    body: [
      `Name: ${feedback.name ?? "(not given)"}`,
      `Email: ${feedback.email ?? "(not given)"}`,
      `Page: ${feedback.page ?? "(unknown)"}`,
      "",
      feedback.message,
    ].join("\n"),
  };
}

export function createSesFeedbackSender(address: string, stage?: string): FeedbackSender {
  const client = new SESv2Client({});
  return async (feedback) => {
    const { subject, body } = feedbackEmail(feedback, stage);
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: `PodiumPanda <${address}>`,
        Destination: { ToAddresses: [address] },
        ReplyToAddresses: feedback.email ? [feedback.email] : undefined,
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: "UTF-8" },
            Body: { Text: { Data: body, Charset: "UTF-8" } },
          },
        },
      }),
    );
  };
}
