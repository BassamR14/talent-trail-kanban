import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { filterApplications, invalidateRelatedQueries, makeSlug, queryKeys, type ApplicationRow } from "@/lib/ats";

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

describe("invalidateRelatedQueries", () => {
  it("invalidates jobs, companies, and pipeline on job changes", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    await invalidateRelatedQueries({ invalidateQueries }, "jobs");
    expect(invalidateQueries.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      queryKeys.jobs(),
      queryKeys.companies,
      queryKeys.applications(),
    ]);
  });

  it("invalidates pipeline, jobs, and companies on candidate/application changes", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    await invalidateRelatedQueries({ invalidateQueries }, "applications");
    expect(invalidateQueries.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      queryKeys.applications(),
      queryKeys.applicationEvents(),
      queryKeys.jobs(),
      queryKeys.companies,
    ]);
  });

  it("invalidates users and companies on user changes", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    await invalidateRelatedQueries({ invalidateQueries }, "users");
    expect(invalidateQueries.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      queryKeys.adminUsers,
      queryKeys.companies,
    ]);
  });

  it("invalidates companies and switcher list on company changes", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    await invalidateRelatedQueries({ invalidateQueries }, "companies");
    expect(invalidateQueries.mock.calls.map(([arg]) => arg.queryKey)).toEqual([queryKeys.companies]);
  });
});
