import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  AdminGetUserCommand,
  ConfirmForgotPasswordCommand,
  GetUserCommand,
  InitiateAuthCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { AuthService } from "./auth";

describe("account registration", () => {
  it("submits registration with a supported locale and no client secret", async () => {
    const send = vi.fn().mockResolvedValue({});
    const auth = new AuthService("client-id", { send });
    await auth.register("musician@example.com", "A-secure-password1!", "en");
    expect(send.mock.calls[0][0].input).toEqual({
      ClientId: "client-id",
      Username: "musician@example.com",
      Password: "A-secure-password1!",
      UserAttributes: [{ Name: "email", Value: "musician@example.com" }],
      ClientMetadata: { locale: "en" },
    });
  });

  it("confirms and resends verification with validated locale", async () => {
    const send = vi.fn().mockResolvedValue({});
    const auth = new AuthService("client-id", { send });
    await auth.confirm("musician@example.com", "123456");
    await auth.resend("musician@example.com", "nl");
    expect(send.mock.calls[0][0].input).toMatchObject({
      ClientId: "client-id",
      Username: "musician@example.com",
      ConfirmationCode: "123456",
    });
    expect(send.mock.calls[1][0].input).toMatchObject({
      ClientId: "client-id",
      Username: "musician@example.com",
      ClientMetadata: { locale: "nl" },
    });
  });

  it("rejects malformed inputs before contacting the identity provider", async () => {
    const send = vi.fn();
    const auth = new AuthService("client-id", { send });
    await expect(auth.register("not an email", "password", "en")).rejects.toThrow();
    await expect(auth.confirm("musician@example.com", "")).rejects.toThrow();
    await expect(auth.resend("musician@example.com", "unsupported")).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("authenticates with Cognito and requires verified email and a provider-resolved subject", async () => {
    const sub = randomUUID();
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        AuthenticationResult: { AccessToken: "provider-token" },
      })
      .mockResolvedValueOnce({
        UserAttributes: [
          { Name: "sub", Value: sub },
          { Name: "email", Value: "musician@example.com" },
          { Name: "email_verified", Value: "true" },
        ],
      });
    const auth = new AuthService("client-id", { send });
    await expect(auth.signIn("musician@example.com", "A-secure-password1!")).resolves.toEqual({
      sub,
      email: "musician@example.com",
    });
    expect(send.mock.calls[0][0]).toBeInstanceOf(InitiateAuthCommand);
    expect(send.mock.calls[0][0].input).toMatchObject({
      ClientId: "client-id",
      AuthFlow: "USER_PASSWORD_AUTH",
      AuthParameters: { USERNAME: "musician@example.com", PASSWORD: "A-secure-password1!" },
    });
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetUserCommand);
    expect(send.mock.calls[1][0].input).toEqual({ AccessToken: "provider-token" });
    await expect(
      new AuthService("client-id", {
        send: vi
          .fn()
          .mockResolvedValueOnce({ AuthenticationResult: { AccessToken: "token" } })
          .mockResolvedValueOnce({ UserAttributes: [{ Name: "email_verified", Value: "false" }] }),
      }).signIn("musician@example.com", "password"),
    ).rejects.toMatchObject({ name: "UnverifiedEmailError" });
  });

  it("rejects authentication challenges that cannot be completed in this flow", async () => {
    const send = vi.fn().mockResolvedValue({ ChallengeName: "SMS_MFA" });
    const auth = new AuthService("client-id", { send });
    await expect(auth.signIn("musician@example.com", "A-secure-password1!")).rejects.toMatchObject({
      name: "AuthChallengeRequiredError",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("requests password reset without distinguishing unknown accounts", async () => {
    const send = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("not found"), { name: "UserNotFoundException" }));
    const auth = new AuthService("client-id", { send });
    await expect(auth.requestPasswordReset("musician@example.com", "nl")).resolves.toBeUndefined();
    expect(send.mock.calls[0][0].input).toMatchObject({
      ClientId: "client-id",
      Username: "musician@example.com",
      ClientMetadata: { locale: "nl" },
    });
  });

  it("confirms password reset and resolves the account subject for session invalidation", async () => {
    const sub = randomUUID();
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        UserAttributes: [{ Name: "sub", Value: sub }],
      })
      .mockResolvedValueOnce({});
    const auth = new AuthService("client-id", { send }, "pool-id");
    await expect(
      auth.confirmPasswordReset("musician@example.com", "123456", "A-new-secure-password1!"),
    ).resolves.toBe(sub);
    expect(send.mock.calls[0][0]).toBeInstanceOf(AdminGetUserCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(ConfirmForgotPasswordCommand);
    expect(send.mock.calls[1][0].input).toMatchObject({
      ClientId: "client-id",
      Username: "musician@example.com",
      ConfirmationCode: "123456",
      Password: "A-new-secure-password1!",
    });
  });

  it("accepts Cognito GUID subjects without enforcing RFC UUID version bits", async () => {
    const sub = "00000000-0000-0000-0000-000000000001";
    const send = vi
      .fn()
      .mockResolvedValueOnce({ AuthenticationResult: { AccessToken: "provider-token" } })
      .mockResolvedValueOnce({
        UserAttributes: [
          { Name: "sub", Value: sub },
          { Name: "email", Value: "musician@example.com" },
          { Name: "email_verified", Value: "true" },
        ],
      })
      .mockResolvedValueOnce({ UserAttributes: [{ Name: "sub", Value: sub }] })
      .mockResolvedValueOnce({});
    const auth = new AuthService("client-id", { send }, "pool-id");

    await expect(auth.signIn("musician@example.com", "A-secure-password1!")).resolves.toEqual({
      sub,
      email: "musician@example.com",
    });
    await expect(
      auth.confirmPasswordReset("musician@example.com", "123456", "A-new-secure-password1!"),
    ).resolves.toBe(sub);
  });

  it("validates reset code and new password before looking up an account", async () => {
    const send = vi.fn();
    const auth = new AuthService("client-id", { send }, "pool-id");
    await expect(
      auth.confirmPasswordReset("musician@example.com", "", "password"),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});
