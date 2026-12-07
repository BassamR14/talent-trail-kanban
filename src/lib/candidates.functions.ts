import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const candidateInput = z.object({ candidateId: z.string().uuid() });
const applicationInput = z.object({ applicationId: z.string().uuid() });

export const deleteCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => candidateInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: candidate, error: candidateError } = await context.supabase
      .from("candidates")
      .select("id,applications(id,cv_path,job:jobs!inner(company_id))")
      .eq("id", data.candidateId)
      .maybeSingle();
    if (candidateError) {
      setResponseStatus(403);
      throw new Error("Could not verify access to this candidate");
    }
    if (!candidate) {
      setResponseStatus(404);
      throw new Error("Candidate not found");
    }

    const applications = (candidate.applications ?? []).map((application) => {
      const job = application.job as unknown as { company_id: string };
      return { id: application.id, cv_path: application.cv_path, company_id: job.company_id };
    });
    try {
      const { removeApplicationCvFiles } = await import("@/lib/cv-cleanup.server");
      const { files } = await removeApplicationCvFiles(applications);
      const { data: deleted, error } = await context.supabase
        .from("candidates")
        .delete()
        .eq("id", candidate.id)
        .select("id")
        .maybeSingle();
      if (error || !deleted)
        throw new Error(
          "CV files were removed, but the candidate could not be deleted. Please retry.",
        );
      return { applications: applications.length, files };
    } catch (error) {
      setResponseStatus(500);
      throw error;
    }
  });

export const deleteApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => applicationInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: application, error: applicationError } = await context.supabase
      .from("applications")
      .select("id,candidate_id,cv_path,job:jobs!inner(company_id)")
      .eq("id", data.applicationId)
      .maybeSingle();
    if (applicationError) {
      setResponseStatus(403);
      throw new Error("Could not verify access to this application");
    }
    if (!application) {
      setResponseStatus(404);
      throw new Error("Application not found");
    }

    const { data: candidateApplications, error: listError } = await context.supabase
      .from("applications")
      .select("id,cv_path")
      .eq("candidate_id", application.candidate_id);
    if (listError || !candidateApplications) {
      setResponseStatus(403);
      throw new Error("Could not verify the candidate's applications");
    }
    const removesCandidate = candidateApplications.length === 1;
    const job = application.job as unknown as { company_id: string };
    try {
      const { removeApplicationCvFiles } = await import("@/lib/cv-cleanup.server");
      const { files } = await removeApplicationCvFiles([
        { id: application.id, cv_path: application.cv_path, company_id: job.company_id },
      ]);
      const { data: deleted, error } = removesCandidate
        ? await context.supabase
            .from("candidates")
            .delete()
            .eq("id", application.candidate_id)
            .select("id")
            .maybeSingle()
        : await context.supabase
            .from("applications")
            .delete()
            .eq("id", application.id)
            .select("id")
            .maybeSingle();
      if (error || !deleted)
        throw new Error(
          "CV files were removed, but the application could not be deleted. Please retry.",
        );
      return { applications: 1, files, candidateDeleted: removesCandidate };
    } catch (error) {
      setResponseStatus(500);
      throw error;
    }
  });
