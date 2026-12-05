import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { applicationSchema, cvError, type ApplyResult } from "@/lib/apply";

export type PublicJob = {
  title: string;
  description: string;
  contact_name: string;
  contact_email: string;
  company_name: string;
};

export const getPublicJob = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data }): Promise<PublicJob | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: job, error } = await supabaseAdmin
      .from("jobs")
      .select("title,description,contact_name,contact_email,status,company:companies(name)")
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) throw new Error("Could not load the job");
    if (!job || job.status !== "open") return null;
    const company = job.company as unknown as { name: string } | null;
    return {
      title: job.title,
      description: job.description,
      contact_name: job.contact_name,
      contact_email: job.contact_email,
      company_name: company?.name ?? "",
    };
  });

export const submitApplication = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    if (!(d instanceof FormData)) throw new Error("Invalid form data");
    const raw = d.get("cv");
    const cv = raw instanceof File && raw.size > 0 ? raw : null;
    const fields = applicationSchema.parse({
      slug: d.get("slug") ?? "",
      full_name: d.get("full_name") ?? "",
      email: d.get("email") ?? "",
      linkedin_url: d.get("linkedin_url") ?? "",
      github_url: d.get("github_url") ?? "",
      consent: d.get("consent") === "on",
      website: d.get("website") ?? "",
    });
    const fileError = cvError(cv);
    if (fileError) throw new Error(fileError);
    return { ...fields, cv };
  })
  .handler(async ({ data }): Promise<ApplyResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: job } = await supabaseAdmin
      .from("jobs")
      .select("id,company_id,status")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!job || job.status !== "open")
      return { ok: false, error: "This position is no longer open." };

    const { data: existing } = await supabaseAdmin
      .from("candidates")
      .select("id")
      .eq("company_id", job.company_id)
      .ilike("email", data.email)
      .limit(1)
      .maybeSingle();

    let candidateId = existing?.id;
    let createdCandidate = false;
    if (!candidateId) {
      const { data: c, error } = await supabaseAdmin
        .from("candidates")
        .insert({
          company_id: job.company_id,
          name: data.full_name,
          email: data.email,
          linkedin_url: data.linkedin_url,
          github_url: data.github_url,
        })
        .select("id")
        .single();
      if (error || !c)
        return { ok: false, error: "Could not submit your application. Please try again." };
      candidateId = c.id;
      createdCandidate = true;
    }

    const { data: app, error: appError } = await supabaseAdmin
      .from("applications")
      .insert({ candidate_id: candidateId, job_id: job.id, stage: "applied" })
      .select("id")
      .single();
    if (appError || !app) {
      if (appError?.code === "23505")
        return { ok: false, error: "You've already applied to this job." };
      if (createdCandidate) await supabaseAdmin.from("candidates").delete().eq("id", candidateId);
      return { ok: false, error: "Could not submit your application. Please try again." };
    }

    if (data.cv) {
      const path = `${job.company_id}/${app.id}.pdf`;
      const { error: upErr } = await supabaseAdmin.storage
        .from("cvs")
        .upload(path, await data.cv.arrayBuffer(), {
          contentType: "application/pdf",
          upsert: false,
        });
      const { error: pathErr } = upErr
        ? { error: upErr }
        : await supabaseAdmin.from("applications").update({ cv_path: path }).eq("id", app.id);
      if (upErr || pathErr) {
        console.error("CV upload failed", upErr ?? pathErr);
        await supabaseAdmin.from("applications").delete().eq("id", app.id);
        if (createdCandidate) await supabaseAdmin.from("candidates").delete().eq("id", candidateId);
        return { ok: false, error: "Could not upload your CV. Please try again." };
      }
    }
    return { ok: true };
  });
