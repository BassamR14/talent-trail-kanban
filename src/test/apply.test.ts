import { describe, expect, it } from "vitest";
import { applicationSchema, cvError, MAX_CV_BYTES } from "@/lib/apply";

const base = {
  slug: "dev-abc",
  full_name: "Ada",
  email: "ada@example.com",
  phone: "",
  linkedin_url: "",
  github_url: "",
  consent: true,
  website: "",
};

describe("apply form rules", () => {
  it("accepts a minimal valid application", () =>
    expect(applicationSchema.safeParse(base).success).toBe(true));
  it("requires name and email", () => {
    expect(applicationSchema.safeParse({ ...base, full_name: " " }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...base, email: "nope" }).success).toBe(false);
  });
  it("rejects invalid optional URLs", () =>
    expect(applicationSchema.safeParse({ ...base, linkedin_url: "linkedin" }).success).toBe(false));
  it("requires consent", () =>
    expect(applicationSchema.safeParse({ ...base, consent: false }).success).toBe(false));
  it("blocks a filled honeypot", () =>
    expect(applicationSchema.safeParse({ ...base, website: "spam" }).success).toBe(false));
  it("CV must be PDF and at most 5 MB", () => {
    expect(cvError(null)).toBeNull();
    expect(cvError({ size: MAX_CV_BYTES, type: "application/pdf", name: "cv.pdf" })).toBeNull();
    expect(
      cvError({ size: MAX_CV_BYTES + 1, type: "application/pdf", name: "cv.pdf" }),
    ).not.toBeNull();
    expect(cvError({ size: 10, type: "image/png", name: "cv.png" })).not.toBeNull();
  });
});
