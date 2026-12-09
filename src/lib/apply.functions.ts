import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { applicationSchema, cvError, MAX_CV_BYTES, type ApplyResult } from "@/lib/apply";
import { normalizeEmail } from "@/lib/ats";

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
      phone: d.get("phone") ?? "",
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

    const email = normalizeEmail(data.email);
    const findCandidate = async () => {
      let offset = 0;
      while (true) {
        const { data: candidates, error } = await supabaseAdmin
          .from("candidates")
          .select("id,email,phone")
          .eq("company_id", job.company_id)
          .order("id")
          .range(offset, offset + 499);
        if (error) throw error;
        const match = (candidates ?? []).find((candidate) => normalizeEmail(candidate.email) === email);
        if (match) return { id: match.id, phone: match.phone };
        if (!candidates || candidates.length < 500) return null;
        offset += candidates.length;
      }
    };

    let existing;
    try {
      existing = await findCandidate();
    } catch (error) {
      console.error("Candidate lookup failed", error);
      return { ok: false, error: "Could not submit your application. Please try again." };
    }
    let candidateId = existing?.id;
    let createdCandidate = false;
    if (!candidateId) {
      const { data: c, error } = await supabaseAdmin
        .from("candidates")
        .insert({
          company_id: job.company_id,
          name: data.full_name,
          email,
          phone: data.phone,
          linkedin_url: data.linkedin_url,
          github_url: data.github_url,
        })
        .select("id")
        .single();
      if (error?.code === "23505") {
        try {
          const concurrentCandidate = await findCandidate();
          if (!concurrentCandidate)
            return { ok: false, error: "Could not submit your application. Please try again." };
          existing = concurrentCandidate;
          candidateId = concurrentCandidate.id;
        } catch (lookupError) {
          console.error("Candidate re-fetch failed after duplicate email conflict", lookupError);
          return { ok: false, error: "Could not submit your application. Please try again." };
        }
      } else if (error || !c) {
        return { ok: false, error: "Could not submit your application. Please try again." };
      } else {
        candidateId = c.id;
        createdCandidate = true;
      }
    }

    if (existing && !existing.phone && data.phone) {
      const { error: phoneError } = await supabaseAdmin
        .from("candidates")
        .update({ phone: data.phone })
        .eq("id", existing.id)
        .is("phone", null);
      if (phoneError) return { ok: false, error: "Could not submit your application. Please try again." };
    }

    const { data: app, error: appError } = await supabaseAdmin
      .from("applications")
      .insert({ candidate_id: candidateId, job_id: job.id, stage: "applied" })
      .select("id")
      .single();
    if (appError || !app) {
      if (appError?.code === "23505")
        return { ok: false, error: "You have already applied to this job" };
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

export const uploadApplicationCv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    if (!(d instanceof FormData)) throw new Error("Invalid form data");
    const applicationId = z.string().uuid().parse(d.get("application_id"));
    const file = d.get("cv");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a CV to upload");
    return { applicationId, file };
  })
  .handler(async ({ data, context }) => {
    const fileError = cvError(data.file);
    if (fileError || data.file.size > MAX_CV_BYTES) throw new Error(fileError ?? "CV must be 5 MB or smaller");

    const { data: application, error: applicationError } = await context.supabase
      .from("applications")
      .select("id,job_id")
      .eq("id", data.applicationId)
      .maybeSingle();
    if (applicationError) throw new Error("Could not verify access to this application");
    if (!application) {
      setResponseStatus(403);
      throw new Error("Forbidden: application access required");
    }

    const { data: job, error: jobError } = await context.supabase
      .from("jobs")
      .select("company_id")
      .eq("id", application.job_id)
      .maybeSingle();
    if (jobError || !job) {
      setResponseStatus(403);
      throw new Error("Forbidden: application access required");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${job.company_id}/${application.id}.pdf`;
    const { error: uploadError } = await supabaseAdmin.storage.from("cvs").upload(path, await data.file.arrayBuffer(), {
      contentType: "application/pdf",
      upsert: true,
    });
    if (uploadError) throw new Error("Could not upload the CV");

    const { error: updateError } = await context.supabase
      .from("applications")
      .update({ cv_path: path })
      .eq("id", application.id);
    if (updateError) throw new Error("Could not save the CV");
    return { ok: true as const };
  });
