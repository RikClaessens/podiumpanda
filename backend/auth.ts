import {
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  GetUserCommand,
  InitiateAuthCommand,
  ResendConfirmationCodeCommand,
  SignUpCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { z } from "zod";
import { cognitoSubSchema } from "../shared/personal.ts";

type AuthCommand =
  | AdminGetUserCommand
  | ConfirmForgotPasswordCommand
  | ConfirmSignUpCommand
  | ForgotPasswordCommand
  | GetUserCommand
  | InitiateAuthCommand
  | ResendConfirmationCodeCommand
  | SignUpCommand;
type AuthClient = { send: (command: AuthCommand) => Promise<unknown> };
const emailSchema = z.email().max(254);
const passwordSchema = z.string().min(1).max(256);
const codeSchema = z.string().trim().min(1).max(64);
const localeSchema = z.enum(["en", "nl"]);

export class UnverifiedEmailError extends Error {
  constructor() {
    super("Verify your email address before signing in.");
    this.name = "UnverifiedEmailError";
  }
}

export class AuthChallengeRequiredError extends Error {
  constructor() {
    super("Additional sign-in verification is required.");
    this.name = "AuthChallengeRequiredError";
  }
}

function defaultClient(): AuthClient {
  const client = new CognitoIdentityProviderClient({});
  return {
    async send(command) {
      if (command instanceof AdminGetUserCommand) return client.send(command);
      if (command instanceof ConfirmForgotPasswordCommand) return client.send(command);
      if (command instanceof ConfirmSignUpCommand) return client.send(command);
      if (command instanceof ForgotPasswordCommand) return client.send(command);
      if (command instanceof GetUserCommand) return client.send(command);
      if (command instanceof InitiateAuthCommand) return client.send(command);
      if (command instanceof ResendConfirmationCodeCommand) return client.send(command);
      return client.send(command);
    },
  };
}

export class AuthService {
  private clientId: string;
  private client: AuthClient;
  private userPoolId?: string;

  constructor(clientId: string, client: AuthClient = defaultClient(), userPoolId?: string) {
    this.clientId = z.string().min(1).parse(clientId);
    this.client = client;
    this.userPoolId = userPoolId;
  }

  async register(email: string, password: string, locale: string) {
    const username = emailSchema.parse(email);
    const secret = passwordSchema.parse(password);
    const language = localeSchema.parse(locale);
    await this.client.send(
      new SignUpCommand({
        ClientId: this.clientId,
        Username: username,
        Password: secret,
        UserAttributes: [{ Name: "email", Value: username }],
        ClientMetadata: { locale: language },
      }),
    );
  }

  async confirm(email: string, code: string) {
    await this.client.send(
      new ConfirmSignUpCommand({
        ClientId: this.clientId,
        Username: emailSchema.parse(email),
        ConfirmationCode: codeSchema.parse(code),
      }),
    );
  }

  async resend(email: string, locale: string) {
    await this.client.send(
      new ResendConfirmationCodeCommand({
        ClientId: this.clientId,
        Username: emailSchema.parse(email),
        ClientMetadata: { locale: localeSchema.parse(locale) },
      }),
    );
  }

  async signIn(email: string, password: string) {
    const response = (await this.client.send(
      new InitiateAuthCommand({
        ClientId: this.clientId,
        AuthFlow: "USER_PASSWORD_AUTH",
        AuthParameters: {
          USERNAME: emailSchema.parse(email),
          PASSWORD: passwordSchema.parse(password),
        },
      }),
    )) as { AuthenticationResult?: { AccessToken?: string } };
    const accessToken = response.AuthenticationResult?.AccessToken;
    if (!accessToken) throw new AuthChallengeRequiredError();
    const user = (await this.client.send(new GetUserCommand({ AccessToken: accessToken }))) as {
      UserAttributes?: { Name?: string; Value?: string }[];
    };
    const attributes = new Map((user.UserAttributes ?? []).map(({ Name, Value }) => [Name, Value]));
    if (attributes.get("email_verified") !== "true") throw new UnverifiedEmailError();
    return {
      sub: cognitoSubSchema.parse(attributes.get("sub")),
      email: z.email().parse(attributes.get("email")),
    };
  }

  async requestPasswordReset(email: string, locale: string) {
    const username = emailSchema.parse(email);
    const language = localeSchema.parse(locale);
    try {
      await this.client.send(
        new ForgotPasswordCommand({
          ClientId: this.clientId,
          Username: username,
          ClientMetadata: { locale: language },
        }),
      );
    } catch (error) {
      if (error instanceof Error && error.name === "UserNotFoundException") return;
      throw error;
    }
  }

  async confirmPasswordReset(email: string, code: string, password: string) {
    if (!this.userPoolId) throw new Error("USER_POOL_ID must be configured.");
    const username = emailSchema.parse(email);
    const confirmationCode = codeSchema.parse(code);
    const newPassword = passwordSchema.parse(password);
    const attributes = (await this.client.send(
      new AdminGetUserCommand({ UserPoolId: this.userPoolId, Username: username }),
    )) as { UserAttributes?: { Name?: string; Value?: string }[] };
    const sub = cognitoSubSchema.parse(
      attributes.UserAttributes?.find((attribute) => attribute.Name === "sub")?.Value,
    );
    await this.client.send(
      new ConfirmForgotPasswordCommand({
        ClientId: this.clientId,
        Username: username,
        ConfirmationCode: confirmationCode,
        Password: newPassword,
      }),
    );
    return sub;
  }
}
