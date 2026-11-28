import { describe, expect, it } from "vitest";
import { feedbackEmail } from "./feedback";

describe("feedback email", () => {
  it("includes the sender's details and keeps line breaks out of the subject", () => {
    const email = feedbackEmail(
      {
        message: "Line one\nLine two",
        name: "Alex\r\nBcc: x@y.z",
        email: "alex@example.com",
        page: "/g/:id",
      },
      "dev",
    );
    expect(email.subject).toBe("[dev] PodiumPanda feedback from Alex Bcc: x@y.z");
    expect(email.body).toContain("Email: alex@example.com");
    expect(email.body).toContain("Page: /g/:id");
    expect(email.body).toMatch(/Line one\nLine two$/);
    expect(feedbackEmail({ message: "Hi" }).subject).toBe("PodiumPanda feedback from Anonymous");
  });
});
