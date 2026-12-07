import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import {
  computeOverviewStats,
  filterApplications,
  getStaleApplications,
  invalidateRelatedQueries,
  makeSlug,
  queryKeys,
  type ApplicationRow,
  type Job,
} from "@/lib/ats";

const app = (id: string, job_id: string, name: string) =>
  ({ id, job_id, stage: "applied", candidate: { name } }) as unknown as ApplicationRow;

describe("board filters", () => {
  const apps = [app("1", "a", "Jane Doe"), app("2", "b", "John Smith")];
  it("filters by job", () =>
    expect(filterApplications(apps, "a", "").map((a) => a.id)).toEqual(["1"]));
  it("filters by candidate name, case-insensitive", () =>
    expect(filterApplications(apps, "", "smi").map((a) => a.id)).toEqual(["2"]));
});

describe("makeSlug", () => {
  it("is url-safe and unique per call", () => {
    const a = makeSlug("Senior Engineer!");
    expect(a).toMatch(/^senior-engineer-[a-z0-9]+$/);
    expect(makeSlug("Senior Engineer!")).not.toBe(a);
  });
});

describe("overview helpers", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const overviewApp = (
    id: string,
    stage: string,
    createdAt: string,
    changedAt: string,
    jobId = "job-1",
  ) =>
    ({
      id,
      job_id: jobId,
      stage,
      created_at: createdAt,
      stage_changed_at: changedAt,
      candidate: { name: id },
      job: { title: "Role" },
    }) as unknown as ApplicationRow;
  const jobs = [
    { id: "job-1", status: "open" },
    { id: "job-2", status: "closed" },
  ] as Job[];

  it("computes open jobs, active, recent, stage and per-job totals", () => {
    const apps = [
      overviewApp("new", "applied", "2026-12-01T12:00:00Z", "2026-12-01T12:00:00Z"),
      overviewApp("screen", "screening", "2026-11-20T12:00:00Z", "2026-11-20T12:00:00Z", "job-2"),
      overviewApp("hire", "hired", "2026-12-06T12:00:00Z", "2026-12-06T12:00:00Z"),
      overviewApp("reject", "rejected", "2026-12-06T12:00:00Z", "2026-12-06T12:00:00Z"),
    ];
    expect(computeOverviewStats(apps, jobs, now)).toEqual({
      openJobs: 1,
      activeCandidates: 2,
      newThisWeek: 3,
      countPerStage: { applied: 1, screening: 1, interview: 0, offer: 0, hired: 1, rejected: 1 },
      activeCandidatesPerJob: { "job-1": 1, "job-2": 1 },
    });
  });

  it("returns stale active-stage applications oldest first", () => {
    const apps = [
      overviewApp("recent", "applied", "2026-12-06T12:00:00Z", "2026-11-30T12:00:00Z"),
      overviewApp("old", "offer", "2026-11-01T12:00:00Z", "2026-11-01T12:00:00Z"),
      overviewApp("older", "interview", "2026-10-01T12:00:00Z", "2026-10-01T12:00:00Z"),
      overviewApp("closed", "hired", "2026-10-01T12:00:00Z", "2026-10-01T12:00:00Z"),
    ];
    expect(getStaleApplications(apps, now).map((application) => application.id)).toEqual([
      "older",
      "old",
    ]);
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
      queryKeys.recentApplicationEvents(),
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
    expect(invalidateQueries.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      queryKeys.companies,
    ]);
  });
});
