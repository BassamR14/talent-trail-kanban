import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { buildApplicationCvPaths, buildCompanyCvPaths } from "@/lib/cv-cleanup";
import {
  buildCandidateExport,
  candidatePhoneHref,
  computeOverviewStats,
  eventActor,
  filterApplications,
  getStaleApplications,
  invalidateRelatedQueries,
  isValidCandidatePhone,
  makeSlug,
  normalizeEmail,
  queryKeys,
  type ApplicationRow,
  type ApplicationEventRow,
  type Job,
  type CandidateExportInput,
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

describe("normalizeEmail", () => {
  it("trims surrounding whitespace", () =>
    expect(normalizeEmail("  jane@example.com  ")).toBe("jane@example.com"));
  it("lowercases mixed case", () =>
    expect(normalizeEmail("Jane.Doe@Example.COM")).toBe("jane.doe@example.com"));
});

describe("buildCandidateExport", () => {
  it("shapes multiple applications, removes staff identity, and assigns safe CV names", () => {
    const input = {
      candidate: {
        id: "candidate-1",
        name: "Jordan Example",
        email: "jordan@example.com",
        phone: "+1 (555) 123-4567",
        linkedin_url: null,
        github_url: null,
        notes: "Interview follow-up",
        created_at: "2026-01-01T10:00:00Z",
      },
      applications: [
        {
          id: "application-1",
          job_title: "Designer/QA:*?",
          company_name: "Example Co",
          stage: "interview",
          rejection_reason: null,
          created_at: "2026-01-02T10:00:00Z",
          stage_changed_at: "2026-01-03T10:00:00Z",
          cv_path: "company/application-1.pdf",
          events: [
            {
              event_type: "stage_changed",
              from_stage: "screening",
              to_stage: "interview",
              detail: null,
              created_at: "2026-01-03T10:00:00Z",
              actor_role: "admin",
              actor_name: "Private Staff Name",
              actor_id: "private-user-id",
            },
            {
              event_type: "application_created",
              from_stage: null,
              to_stage: "applied",
              detail: null,
              created_at: "2026-01-02T10:00:00Z",
              actor_role: null,
              actor_name: "Private Applicant Name",
              actor_id: "private-applicant-id",
            },
          ],
        },
        {
          id: "application-2",
          job_title: "Designer/QA:*?",
          company_name: "Example Co",
          stage: "applied",
          rejection_reason: null,
          created_at: "2026-01-04T10:00:00Z",
          stage_changed_at: "2026-01-04T10:00:00Z",
          cv_path: "company/application-2.pdf",
          events: [],
        },
        {
          id: "application-3",
          job_title: "Research (Ops)",
          company_name: "Example Co",
          stage: "applied",
          rejection_reason: null,
          created_at: "2026-01-05T10:00:00Z",
          stage_changed_at: "2026-01-05T10:00:00Z",
          cv_path: null,
          events: [],
        },
      ],
    } as unknown as CandidateExportInput;
    const result = buildCandidateExport(
      input,
      new Date("2026-02-01T00:00:00Z"),
      new Set(["application-2"]),
    );
    const json = JSON.stringify(result.data);
    expect(result.data.applications.map((application) => application.cv_file_name)).toEqual([
      "Designer_QA___.pdf",
      "Designer_QA___ 2.pdf",
      null,
    ]);
    expect(result.cvFiles.map((file) => file.filename)).toEqual([
      "Designer_QA___.pdf",
      "Designer_QA___ 2.pdf",
    ]);
    expect(result.cvFiles.every((file) => /^[A-Za-z0-9 ._-]+$/.test(file.filename))).toBe(true);
    expect(result.data.applications[0]?.events.map((event) => event.actor)).toEqual([
      "Recruiter",
      "Applicant",
    ]);
    expect(json).not.toContain("Private Staff Name");
    expect(json).not.toContain("private-user-id");
    expect(json).not.toContain("candidate-1");
    expect(json).not.toContain("application-1");
    expect(json).not.toContain("company/application-1.pdf");
    expect(result.summary).not.toContain("Private Staff Name");
    expect(result.summary).not.toContain("candidate-1");
    expect(result.summary).not.toContain("company/application-1.pdf");
    expect(result.summary).toContain("Designer_QA___ 2.pdf (unavailable)");
    expect(result.summary).toContain("CV: None");
    expect(result.data.exported_at).toBe("2026-02-01T00:00:00.000Z");
    expect(result.data.candidate.phone).toBe("+1 (555) 123-4567");
    expect(result.summary).toContain("Phone: +1 (555) 123-4567");
  });
});

describe("candidate phone", () => {
  it("allows an empty number or 6 to 20 digits with common formatting", () => {
    expect(isValidCandidatePhone("")).toBe(true);
    expect(isValidCandidatePhone(" +1 (555) 123-4567 ")).toBe(true);
    expect(isValidCandidatePhone("12345")).toBe(false);
    expect(isValidCandidatePhone("123456789012345678901")).toBe(false);
    expect(isValidCandidatePhone("12345abc678")).toBe(false);
  });

  it("builds a tel link with formatting removed and a leading plus preserved", () => {
    expect(candidatePhoneHref(" +1 (555) 123-4567 ")).toBe("tel:+15551234567");
    expect(candidatePhoneHref("(555) 123-4567")).toBe("tel:5551234567");
  });
});

describe("buildApplicationCvPaths", () => {
  it("includes saved and conventional paths and removes duplicates", () => {
    expect(
      buildApplicationCvPaths([
        { id: "app-1", cv_path: "company-1/app-1.pdf", company_id: "company-1" },
        { id: "app-2", cv_path: "legacy/custom.pdf", company_id: "company-1" },
        { id: "app-3", cv_path: null, company_id: "company-2" },
      ]),
    ).toEqual([
      "company-1/app-1.pdf",
      "legacy/custom.pdf",
      "company-1/app-2.pdf",
      "company-2/app-3.pdf",
    ]);
  });
});

describe("buildCompanyCvPaths", () => {
  it("builds bucket-relative paths for files and skips folder entries", () => {
    expect(
      buildCompanyCvPaths("company-1", [
        { name: "app-1.pdf", id: "file-id" },
        { name: "archive", id: null },
      ]),
    ).toEqual(["company-1/app-1.pdf"]);
  });
});

describe("eventActor", () => {
  const event = (values: Partial<ApplicationEventRow>) => values as ApplicationEventRow;
  it("shows Applicant when actor_role is null even if the actor id was cleared", () => {
    expect(
      eventActor(event({ actor_id: null, actor_role: null, actor_name: "Former admin" })),
    ).toBe("Applicant");
  });
  it("uses the saved name or Team member and keeps the admin suffix", () => {
    expect(
      eventActor(event({ actor_id: null, actor_role: "customer", actor_name: "Former user" })),
    ).toBe("Former user");
    expect(eventActor(event({ actor_role: "customer", actor_name: "  " }))).toBe("Team member");
    expect(eventActor(event({ actor_role: "admin", actor_name: "Former admin" }))).toBe(
      "Former admin (admin)",
    );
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

  it("invalidates all admin deletion dependencies", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    await invalidateRelatedQueries({ invalidateQueries }, "adminDeletion");
    expect(invalidateQueries.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      queryKeys.companies,
      queryKeys.adminUsers,
      queryKeys.jobs(),
      queryKeys.applications(),
      queryKeys.applicationEvents(),
      queryKeys.recentApplicationEvents(),
    ]);
  });
});
