import type { CustomMessageSignUpTriggerEvent } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { handler } from "./account-email";

const signup: CustomMessageSignUpTriggerEvent = {
  version: "1",
  region: "eu-west-1",
  userPoolId: "pool",
  triggerSource: "CustomMessage_SignUp",
  userName: "user",
  callerContext: { awsSdkVersion: "1", clientId: "client" },
  request: {
    userAttributes: {},
    codeParameter: "{####}",
    linkParameter: "{##link##}",
    usernameParameter: null,
    clientMetadata: { locale: "en" },
  },
  response: { smsMessage: null, emailMessage: null, emailSubject: null },
};

describe("account email", () => {
  it("welcomes new users with a styled verification code", async () => {
    const result = await handler(structuredClone(signup));
    expect(result.response.emailSubject).toContain("Welcome");
    expect(result.response.emailMessage).toContain("{####}");
    expect(result.response.emailMessage).toContain("PodiumPanda");
    expect(result.response.emailMessage).toContain("style=");
    expect(result.response.emailMessage).not.toContain("<img");
  });

  it("localizes resend and password-reset messages without mixing their purposes", async () => {
    const resend = await handler({
      ...structuredClone(signup),
      triggerSource: "CustomMessage_ResendCode",
      request: { ...signup.request, clientMetadata: { locale: "nl" } },
    });
    const reset = await handler({
      ...structuredClone(signup),
      triggerSource: "CustomMessage_ForgotPassword",
      request: { ...signup.request, clientMetadata: { locale: "nl" } },
    });
    expect(resend.response.emailSubject).toContain("Welkom");
    expect(reset.response.emailSubject).toContain("wachtwoord");
    expect(reset.response.emailMessage).toContain("{####}");
    expect(reset.response.emailMessage).not.toContain("Welkom");
  });

  it("uses a safe fallback for unsupported locale metadata and leaves unrelated events alone", async () => {
    const fallback = await handler({
      ...structuredClone(signup),
      request: { ...signup.request, clientMetadata: { locale: '<img src="bad">' } },
    });
    expect(fallback.response.emailSubject).toContain("Welkom");
    expect(fallback.response.emailMessage).not.toContain('<img src="bad">');
    const other = {
      ...structuredClone(signup),
      triggerSource: "CustomMessage_Authentication" as const,
    };
    expect(await handler(other)).toEqual(other);
  });
});
