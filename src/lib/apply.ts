import { z } from "zod";
import { isValidCandidatePhone } from "@/lib/ats";

export const MAX_CV_BYTES = 5 * 1024 * 1024;

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/\S+\.\S+/i.test(v), {
    message: "Enter a valid URL (https://…)",
  })
  .transform((v) => (v === "" ? null : v));

export const applicationSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  full_name: z.string().trim().min(1, "Full name is required").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(255),
  phone: z.string().trim().refine(isValidCandidatePhone, "Enter a valid phone number").transform((value) => value || null),
  linkedin_url: optionalUrl,
  github_url: optionalUrl,
  consent: z.literal(true, { message: "Consent is required" }),
  website: z.string().max(0, "Spam detected"), // honeypot: must stay empty
});

/** Returns an error message, or null when the file is acceptable (or absent). */
export function cvError(file: { size: number; type: string; name: string } | null) {
  if (!file || file.size === 0) return null;
  if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf"))
    return "CV must be a PDF file";
  if (file.size > MAX_CV_BYTES) return "CV must be 5 MB or smaller";
  return null;
}

export type ApplyResult = { ok: true } | { ok: false; error: string };
