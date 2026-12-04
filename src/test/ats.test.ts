import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { filterApplications, makeSlug, type ApplicationRow } from "@/lib/ats";

const app = (id: string, job_id: string, name: string) => ({ id, job_id, stage: "applied", candidate: { name } }) as unknown as ApplicationRow;

describe("board filters", () => {
  const apps = [app("1", "a", "Jane Doe"), app("2", "b", "John Smith")];
  it("filters by job", () => expect(filterApplications(apps, "a", "").map((a) => a.id)).toEqual(["1"]));
  it("filters by candidate name, case-insensitive", () => expect(filterApplications(apps, "", "smi").map((a) => a.id)).toEqual(["2"]));
});

describe("makeSlug", () => {
  it("is url-safe and unique per call", () => {
    const a = makeSlug("Senior Engineer!");
    expect(a).toMatch(/^senior-engineer-[a-z0-9]+$/);
    expect(makeSlug("Senior Engineer!")).not.toBe(a);
  });
});
