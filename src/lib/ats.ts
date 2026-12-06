import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const queryKeys = {
  companies: ["companies"] as const,
  jobs: (companyId?: string) => (companyId === undefined ? (["jobs"] as const) : (["jobs", companyId] as const)),
  applications: (companyId?: string) =>
    companyId === undefined ? (["applications"] as const) : (["applications", companyId] as const),
  applicationEvents: (applicationId?: string) =>
    applicationId === undefined ? (["application-events"] as const) : (["application-events", applicationId] as const),
  adminUsers: ["admin-users"] as const,
};

const INVALIDATION_DEPS = {
  jobs: [queryKeys.jobs(), queryKeys.companies, queryKeys.applications()],
  applications: [queryKeys.applications(), queryKeys.applicationEvents(), queryKeys.jobs(), queryKeys.companies],
  users: [queryKeys.adminUsers, queryKeys.companies],
  companies: [queryKeys.companies],
} as const;

export type InvalidationScope = keyof typeof INVALIDATION_DEPS;

export function invalidateRelatedQueries(qc: Pick<QueryClient, "invalidateQueries">, scope: InvalidationScope) {
  return Promise.all(INVALIDATION_DEPS[scope].map((queryKey) => qc.invalidateQueries({ queryKey })));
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
    type CompanyResult = { id: string; name: string; created_at: string; profiles: { count: number }[]; jobs: { count: number }[] };
    return ((data ?? []) as unknown as CompanyResult[]).map(({ profiles, jobs, ...company }) => ({
      ...company,
      user_count: profiles[0]?.count ?? 0,
      job_count: jobs[0]?.count ?? 0,
    }));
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
  candidate: { id: string; name: string; email: string; linkedin_url: string | null; github_url: string | null; notes: string | null };
  job: { id: string; title: string };
};

export function applicationsQuery(companyId?: string) {
  return {
    queryKey: queryKeys.applications(companyId ?? "current"),
    queryFn: async () => {
      let query = supabase
        .from("applications")
        .select("id,stage,job_id,created_at,cv_path,rejection_reason,stage_changed_at,candidate:candidates(id,name,email,linkedin_url,github_url,notes),job:jobs!inner(id,title)");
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
        .select("id,application_id,event_type,from_stage,to_stage,actor_id,actor_name,actor_role,detail,created_at")
        .eq("application_id", applicationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ApplicationEventRow[];
    },
  };
}

export function filterApplications(apps: ApplicationRow[], jobId: string, q: string) {
  const term = q.trim().toLowerCase();
  return apps.filter((a) => (!jobId || a.job_id === jobId) && (!term || a.candidate.name.toLowerCase().includes(term)));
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
