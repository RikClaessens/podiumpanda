import type { CustomMessageTriggerEvent } from "aws-lambda";

const messages = {
  en: {
    welcomeSubject: "Welcome to PodiumPanda - verify your email",
    welcomeTitle: "Welcome to PodiumPanda!",
    welcomeBody:
      "We're glad you're here. Enter this code in PodiumPanda to verify your email and finish creating your account.",
    resetSubject: "Reset your PodiumPanda password",
    resetTitle: "Reset your password",
    resetBody: "Enter this code in PodiumPanda to choose a new password.",
    footer: "If you didn't request this email, you can ignore it.",
    tagline: "Make room for music.",
  },
  nl: {
    welcomeSubject: "Welkom bij PodiumPanda - bevestig je e-mailadres",
    welcomeTitle: "Welkom bij PodiumPanda!",
    welcomeBody:
      "Wat fijn dat je er bent. Vul deze code in bij PodiumPanda om je e-mailadres te bevestigen en je account aan te maken.",
    resetSubject: "Stel je PodiumPanda-wachtwoord opnieuw in",
    resetTitle: "Stel je wachtwoord opnieuw in",
    resetBody: "Vul deze code in bij PodiumPanda om een nieuw wachtwoord te kiezen.",
    footer: "Heb je deze e-mail niet aangevraagd? Dan kun je hem negeren.",
    tagline: "Maak ruimte voor muziek.",
  },
} as const;

export async function handler(
  event: CustomMessageTriggerEvent,
): Promise<CustomMessageTriggerEvent> {
  const reset = event.triggerSource === "CustomMessage_ForgotPassword";
  if (
    !reset &&
    event.triggerSource !== "CustomMessage_SignUp" &&
    event.triggerSource !== "CustomMessage_ResendCode"
  ) {
    return event;
  }
  const text = messages[event.request.clientMetadata?.locale === "en" ? "en" : "nl"];
  const title = reset ? text.resetTitle : text.welcomeTitle;
  const body = reset ? text.resetBody : text.welcomeBody;
  event.response.emailSubject = reset ? text.resetSubject : text.welcomeSubject;
  event.response.emailMessage = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f8f7fc;color:#301348;font-family:Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3d5ea;border-radius:20px;padding:32px">
<p style="font-size:20px;font-weight:bold;color:#4b1d8b">PodiumPanda</p>
<h1 style="font-size:26px;color:#4b1d8b">${title}</h1>
<p style="font-size:16px;line-height:1.6">${body}</p>
<p style="background:#eee1ff;border-radius:12px;padding:20px;text-align:center;font-size:28px;font-weight:bold;letter-spacing:4px;color:#4b1d8b">${event.request.codeParameter}</p>
<p style="font-size:14px;line-height:1.5;color:#6b547b">${text.footer}</p>
</div><p style="text-align:center;font-size:14px;color:#6b547b">${text.tagline}</p>
</body></html>`;
  return event;
}
