import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

export const feedbackSchema = z.object({
  message: z.string().trim().min(1, "Please write a message.").max(5000),
  name: optionalText(100),
  email: z
    .union([z.literal(""), z.email("Please enter a valid email address.").max(254)])
    .optional()
    .transform((value) => value || undefined),
  page: optionalText(500),
  // Honeypot: hidden from people, so only bots fill it in.
  website: z.string().max(500).optional(),
});

export type Feedback = z.input<typeof feedbackSchema>;
