import { supabase } from "@/integrations/supabase/client";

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

export const jobsQuery = {
  queryKey: ["jobs"],
  queryFn: async () => {
    const { data, error } = await supabase.from("jobs").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return data as Job[];
  },
};

export type ApplicationRow = {
  id: string;
  stage: Stage;
  job_id: string;
  created_at: string;
  candidate: { id: string; name: string; email: string; linkedin_url: string | null; github_url: string | null; notes: string | null };
  job: { id: string; title: string };
};

export const applicationsQuery = {
  queryKey: ["applications"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("applications")
      .select("id,stage,job_id,created_at,candidate:candidates(id,name,email,linkedin_url,github_url,notes),job:jobs(id,title)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as unknown as ApplicationRow[];
  },
};

export function filterApplications(apps: ApplicationRow[], jobId: string, q: string) {
  const term = q.trim().toLowerCase();
  return apps.filter((a) => (!jobId || a.job_id === jobId) && (!term || a.candidate.name.toLowerCase().includes(term)));
}
