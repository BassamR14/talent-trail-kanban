import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const queryKeys = {
  companies: ["companies"] as const,
  jobs: (companyId?: string) =>
    companyId === undefined ? (["jobs"] as const) : (["jobs", companyId] as const),
  applications: (companyId?: string) =>
    companyId === undefined ? (["applications"] as const) : (["applications", companyId] as const),
  applicationEvents: (applicationId?: string) =>
    applicationId === undefined
      ? (["application-events"] as const)
      : (["application-events", applicationId] as const),
  recentApplicationEvents: (companyId?: string) =>
    companyId === undefined
      ? (["recent-application-events"] as const)
      : (["recent-application-events", companyId] as const),
  adminUsers: ["admin-users"] as const,
  platformSummary: ["platform-summary"] as const,
};

const INVALIDATION_DEPS = {
  jobs: [queryKeys.jobs(), queryKeys.companies, queryKeys.applications()],
  applications: [
    queryKeys.applications(),
    queryKeys.applicationEvents(),
    queryKeys.recentApplicationEvents(),
    queryKeys.jobs(),
    queryKeys.companies,
  ],
  users: [queryKeys.adminUsers, queryKeys.companies],
  companies: [queryKeys.companies],
  adminDeletion: [
    queryKeys.companies,
    queryKeys.adminUsers,
    queryKeys.jobs(),
    queryKeys.applications(),
    queryKeys.applicationEvents(),
    queryKeys.recentApplicationEvents(),
  ],
} as const;

export type InvalidationScope = keyof typeof INVALIDATION_DEPS;

export function invalidateRelatedQueries(
  qc: Pick<QueryClient, "invalidateQueries">,
  scope: InvalidationScope,
) {
  return Promise.all(
    INVALIDATION_DEPS[scope].map((queryKey) => qc.invalidateQueries({ queryKey })),
  );
}

export const STAGES = ["applied", "screening", "interview", "offer", "hired", "rejected"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = {
  applied: "Applied",
  screening: "Screening",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
};

export type Job = {
  id: string;
  company_id: string;
  title: string;
  description: string;
  contact_name: string;
  contact_email: string;
  status: "open" | "closed";
  slug: string;
  created_at: string;
};

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isValidCandidatePhone(value: string) {
  const phone = value.trim();
  if (!phone) return true;
  return /^[\d\s+()-]+$/.test(phone) && (phone.match(/\d/g)?.length ?? 0) >= 6 && (phone.match(/\d/g)?.length ?? 0) <= 20;
}

export function candidatePhoneHref(value: string) {
  const hasLeadingPlus = value.trim().startsWith("+");
  const digits = value.replace(/\D/g, "");
  return `tel:${hasLeadingPlus ? "+" : ""}${digits}`;
}

export type OverviewStats = {
  openJobs: number;
  activeCandidates: number;
  newThisWeek: number;
  countPerStage: Record<Stage, number>;
  activeCandidatesPerJob: Record<string, number>;
};

const ACTIVE_STAGES: Stage[] = ["applied", "screening", "interview", "offer"];

export function computeOverviewStats(
  applications: ApplicationRow[],
  jobs: Job[],
  now = new Date(),
): OverviewStats {
  const countPerStage = Object.fromEntries(STAGES.map((stage) => [stage, 0])) as Record<
    Stage,
    number
  >;
  const activeCandidatesPerJob: Record<string, number> = {};
  const weekAgo = now.getTime() - 7 * 86_400_000;
  let activeCandidates = 0;
  let newThisWeek = 0;
  for (const application of applications) {
    countPerStage[application.stage] += 1;
    if (ACTIVE_STAGES.includes(application.stage)) {
      activeCandidates += 1;
      activeCandidatesPerJob[application.job_id] =
        (activeCandidatesPerJob[application.job_id] ?? 0) + 1;
    }
    const created = new Date(application.created_at).getTime();
    if (created >= weekAgo && created <= now.getTime()) newThisWeek += 1;
  }
  return {
    openJobs: jobs.filter((job) => job.status === "open").length,
    activeCandidates,
    newThisWeek,
    countPerStage,
    activeCandidatesPerJob,
  };
}

export function getStaleApplications(applications: ApplicationRow[], now = new Date(), days = 14) {
  const threshold = now.getTime() - days * 86_400_000;
  return applications
    .filter(
      (application) =>
        ACTIVE_STAGES.includes(application.stage) &&
        new Date(application.stage_changed_at).getTime() < threshold,
    )
    .sort(
      (a, b) => new Date(a.stage_changed_at).getTime() - new Date(b.stage_changed_at).getTime(),
    );
}

export function makeSlug(title: string) {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  const suffix = Math.random().toString(36).slice(2, 8);
  return base ? `${base}-${suffix}` : suffix;
}

export type Company = {
  id: string;
  name: string;
  created_at: string;
  user_count: number;
  job_count: number;
};

export const companiesQuery = {
  queryKey: queryKeys.companies,
  queryFn: async () => {
    const { data, error } = await supabase
      .from("companies")
      .select("id,name,created_at,profiles(count),jobs(count)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    type CompanyResult = {
      id: string;
      name: string;
      created_at: string;
      profiles: { count: number }[];
      jobs: { count: number }[];
    };
    return ((data ?? []) as unknown as CompanyResult[]).map(({ profiles, jobs, ...company }) => ({
      ...company,
      user_count: profiles[0]?.count ?? 0,
      job_count: jobs[0]?.count ?? 0,
    }));
  },
};

export const platformSummaryQuery = {
  queryKey: queryKeys.platformSummary,
  queryFn: async () => {
    const [companies, users, jobs, candidates] = await Promise.all([
      supabase.from("companies").select("id", { count: "exact", head: true }),
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "open"),
      supabase.from("candidates").select("id", { count: "exact", head: true }),
    ]);
    const error = companies.error ?? users.error ?? jobs.error ?? candidates.error;
    if (error) throw error;
    return {
      companies: companies.count ?? 0,
      users: users.count ?? 0,
      openJobs: jobs.count ?? 0,
      candidates: candidates.count ?? 0,
    };
  },
};

export function jobsQuery(companyId?: string) {
  return {
    queryKey: queryKeys.jobs(companyId ?? "current"),
    queryFn: async () => {
      let query = supabase.from("jobs").select("*");
      if (companyId) query = query.eq("company_id", companyId);
      const { data, error } = await query.order("created_at", { ascending: false });
      if (error) throw error;
      return data as Job[];
    },
  };
}

export type ApplicationRow = {
  id: string;
  stage: Stage;
  job_id: string;
  created_at: string;
  cv_path: string | null;
  rejection_reason: string | null;
  stage_changed_at: string;
  candidate: {
    id: string;
    name: string;
    email: string;
    linkedin_url: string | null;
    github_url: string | null;
    phone: string | null;
    notes: string | null;
  };
  job: { id: string; title: string };
};

export function applicationsQuery(companyId?: string) {
  return {
    queryKey: queryKeys.applications(companyId ?? "current"),
    queryFn: async () => {
      let query = supabase
        .from("applications")
        .select(
          "id,stage,job_id,created_at,cv_path,rejection_reason,stage_changed_at,candidate:candidates(id,name,email,linkedin_url,github_url,phone,notes),job:jobs!inner(id,title)",
        );
      if (companyId) query = query.eq("job.company_id", companyId);
      const { data, error } = await query.order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as ApplicationRow[];
    },
  };
}

export type ApplicationEventRow = {
  id: string;
  application_id: string;
  event_type: string;
  from_stage: Stage | null;
  to_stage: Stage | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  detail: string | null;
  created_at: string;
};

export type CandidateExportInput = {
  candidate: Pick<
    ApplicationRow["candidate"],
    "id" | "name" | "email" | "linkedin_url" | "github_url" | "phone" | "notes"
  > & { created_at: string };
  applications: Array<{
    id: string;
    job_title: string;
    company_name: string;
    stage: Stage;
    rejection_reason: string | null;
    created_at: string;
    stage_changed_at: string;
    cv_path: string | null;
    events: Array<
      Pick<
        ApplicationEventRow,
        "event_type" | "from_stage" | "to_stage" | "detail" | "created_at" | "actor_role"
      >
    >;
  }>;
};

function safeCvFilenameBase(value: string) {
  const ascii = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const safe = ascii
    .replace(/[^A-Za-z0-9 ._-]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "");
  return safe || "Job";
}

export function safeCandidateExportName(value: string) {
  return safeCvFilenameBase(value);
}

export function buildCandidateExport(
  input: CandidateExportInput,
  exportedAt = new Date(),
  unavailableCvApplicationIds: ReadonlySet<string> = new Set(),
) {
  const usedNames = new Set<string>();
  const cvFiles: Array<{ application_id: string; path: string; filename: string }> = [];
  const applications = input.applications.map((application) => {
    let cvFileName: string | null = null;
    if (application.cv_path) {
      const base = safeCvFilenameBase(application.job_title);
      let suffix = 1;
      cvFileName = `${base}.pdf`;
      while (usedNames.has(cvFileName.toLowerCase())) {
        suffix += 1;
        cvFileName = `${base} ${suffix}.pdf`;
      }
      usedNames.add(cvFileName.toLowerCase());
      cvFiles.push({
        application_id: application.id,
        path: application.cv_path,
        filename: cvFileName,
      });
    }
    return {
      job_title: application.job_title,
      company_name: application.company_name,
      stage: application.stage,
      rejection_reason: application.rejection_reason,
      created_at: application.created_at,
      stage_changed_at: application.stage_changed_at,
      cv_file_name: cvFileName,
      events: application.events.map((event) => ({
        event_type: event.event_type,
        from_stage: event.from_stage,
        to_stage: event.to_stage,
        detail: event.detail,
        created_at: event.created_at,
        actor: event.actor_role === null ? "Applicant" : "Recruiter",
      })),
    };
  });
  const data = {
    exported_at: exportedAt.toISOString(),
    note: "This archive contains the candidate profile, all applications and events across jobs, and available CV files.",
    candidate: {
      name: input.candidate.name,
      email: input.candidate.email,
      linkedin_url: input.candidate.linkedin_url,
      github_url: input.candidate.github_url,
      phone: input.candidate.phone,
      notes: input.candidate.notes,
      created_at: input.candidate.created_at,
    },
    applications,
  };
  const summary = [
    "Candidate data export",
    `Exported at: ${data.exported_at}`,
    data.note,
    "",
    "Candidate",
    `Name: ${data.candidate.name}`,
    `Email: ${data.candidate.email}`,
    `Phone: ${data.candidate.phone ?? "None"}`,
    `LinkedIn: ${data.candidate.linkedin_url ?? "None"}`,
    `GitHub: ${data.candidate.github_url ?? "None"}`,
    `Notes: ${data.candidate.notes ?? "None"}`,
    `Created at: ${data.candidate.created_at}`,
    "",
    "Applications",
    ...(input.applications.length
      ? input.applications.flatMap((application, index) => {
          const exportedApplication = applications[index]!;
          const cvStatus = !exportedApplication.cv_file_name
            ? "None"
            : unavailableCvApplicationIds.has(application.id)
              ? `${exportedApplication.cv_file_name} (unavailable)`
              : exportedApplication.cv_file_name;
          return [
            `${index + 1}. ${exportedApplication.job_title} — ${exportedApplication.company_name}`,
            `   Stage: ${exportedApplication.stage}`,
            `   Rejection reason: ${exportedApplication.rejection_reason ?? "None"}`,
            `   Applied at: ${exportedApplication.created_at}`,
            `   Stage changed at: ${exportedApplication.stage_changed_at}`,
            `   CV: ${cvStatus}`,
            "   Events:",
            ...(exportedApplication.events.length
              ? exportedApplication.events.map((event) => {
                  const stages =
                    event.from_stage && event.to_stage
                      ? ` (${event.from_stage} → ${event.to_stage})`
                      : "";
                  return `   - ${event.event_type}${stages}: ${event.detail ?? ""} [${event.actor}, ${event.created_at}]`;
                })
              : ["   - None"]),
          ];
        })
      : ["None"]),
  ].join("\n");
  return { data, summary, cvFiles };
}

export function applicationEventsQuery(applicationId: string) {
  return {
    queryKey: queryKeys.applicationEvents(applicationId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("application_events")
        .select(
          "id,application_id,event_type,from_stage,to_stage,actor_id,actor_name,actor_role,detail,created_at",
        )
        .eq("application_id", applicationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ApplicationEventRow[];
    },
  };
}

export type RecentApplicationEventRow = ApplicationEventRow & {
  application: { candidate: { name: string } | null; job: { title: string } | null };
};

export function recentApplicationEventsQuery(companyId?: string) {
  return {
    queryKey: queryKeys.recentApplicationEvents(companyId),
    queryFn: async () => {
      let query = supabase
        .from("application_events")
        .select(
          "id,application_id,event_type,from_stage,to_stage,actor_id,actor_name,actor_role,detail,created_at,application:applications!inner(candidate:candidates(name),job:jobs!inner(title))",
        );
      if (companyId) query = query.eq("application.job.company_id", companyId);
      const { data, error } = await query.order("created_at", { ascending: false }).limit(10);
      if (error) throw error;
      return (data ?? []) as unknown as RecentApplicationEventRow[];
    },
  };
}

export function eventDescription(event: ApplicationEventRow) {
  if (event.from_stage && event.to_stage)
    return `Moved from ${STAGE_LABELS[event.from_stage]} to ${STAGE_LABELS[event.to_stage]}`;
  const type = event.event_type.toLowerCase();
  if (type.includes("cv")) return "CV uploaded";
  if (type.includes("appl")) return "Applied";
  return event.event_type.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function eventActor(event: ApplicationEventRow) {
  if (!event.actor_role) return "Applicant";
  const name = event.actor_name?.trim() || "Team member";
  return event.actor_role === "admin" ? `${name} (admin)` : name;
}

export function relativeTime(value: string) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  const [amount, unit] =
    abs < 60
      ? [seconds, "second"]
      : abs < 3600
        ? [Math.round(seconds / 60), "minute"]
        : abs < 86400
          ? [Math.round(seconds / 3600), "hour"]
          : abs < 2_592_000
            ? [Math.round(seconds / 86400), "day"]
            : abs < 31_536_000
              ? [Math.round(seconds / 2_592_000), "month"]
              : [Math.round(seconds / 31_536_000), "year"];
  return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(
    amount,
    unit as Intl.RelativeTimeFormatUnit,
  );
}

export function filterApplications(apps: ApplicationRow[], jobId: string, q: string) {
  const term = q.trim().toLowerCase();
  return apps.filter(
    (a) =>
      (!jobId || a.job_id === jobId) && (!term || a.candidate.name.toLowerCase().includes(term)),
  );
}

export function publicApplyUrl(slug: string, origin: string) {
  return `${origin}/apply/${encodeURIComponent(slug)}`;
}

/** Short-lived signed URL; storage policies limit customers to their own company's folder. */
export async function getCvUrl(path: string) {
  const { data, error } = await supabase.storage.from("cvs").createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}
