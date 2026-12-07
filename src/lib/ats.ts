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
          "id,stage,job_id,created_at,cv_path,rejection_reason,stage_changed_at,candidate:candidates(id,name,email,linkedin_url,github_url,notes),job:jobs!inner(id,title)",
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
