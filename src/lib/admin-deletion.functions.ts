import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

const userInput = z.object({ userId: z.string().uuid() });
const companyInput = z.object({ companyId: z.string().uuid(), confirmName: z.string() });
const companyIdInput = z.object({ companyId: z.string().uuid() });

async function verifyAdmin(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const { data: caller, error } = await context.supabase
    .from("profiles")
    .select("role")
    .eq("id", context.userId)
    .maybeSingle();
  if (error || caller?.role !== "admin") {
    setResponseStatus(403);
    throw new Error("Forbidden: admin access required");
  }
}

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => userInput.parse(input))
  .handler(async ({ data, context }) => {
    await verifyAdmin(context);
    if (data.userId === context.userId) {
      setResponseStatus(403);
      throw new Error("You cannot delete your own account");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(`Could not delete the user: ${error.message}`);
    return { userId: data.userId };
  });

export const getCompanyDeletionPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => companyIdInput.parse(input))
  .handler(async ({ data, context }) => {
    await verifyAdmin(context);
    const { data: company, error: companyError } = await context.supabase
      .from("companies")
      .select("id,name")
      .eq("id", data.companyId)
      .maybeSingle();
    if (companyError) {
      setResponseStatus(500);
      throw new Error(`Could not load company: ${companyError.message}`);
    }
    if (!company) {
      setResponseStatus(404);
      throw new Error(companyError?.message ?? "Company not found");
    }
    const [users, jobs, candidates] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("company_id", company.id)
        .eq("role", "customer"),
      context.supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("company_id", company.id),
      context.supabase
        .from("candidates")
        .select("id", { count: "exact", head: true })
        .eq("company_id", company.id),
    ]);
    const countError = users.error ?? jobs.error ?? candidates.error;
    if (countError)
      throw new Error(`Could not load company deletion counts: ${countError.message}`);
    const { listCompanyCvPaths } = await import("@/lib/cv-cleanup.server");
    const cvPaths = await listCompanyCvPaths(company.id);
    return {
      companyId: company.id,
      companyName: company.name,
      users: users.count ?? 0,
      jobs: jobs.count ?? 0,
      candidates: candidates.count ?? 0,
      cvFiles: cvPaths.length,
    };
  });

export const deleteCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => companyInput.parse(input))
  .handler(async ({ data, context }) => {
    await verifyAdmin(context);
    const { data: company, error: companyError } = await context.supabase
      .from("companies")
      .select("id,name")
      .eq("id", data.companyId)
      .maybeSingle();
    if (companyError) {
      setResponseStatus(500);
      throw new Error(`Could not load company: ${companyError.message}`);
    }
    if (!company) {
      setResponseStatus(404);
      throw new Error("Company not found");
    }
    if (data.confirmName !== company.name) {
      setResponseStatus(400);
      throw new Error("The company name does not match");
    }

    let filesDeleted = 0;
    let usersDeleted = 0;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const { removeCompanyCvFiles } = await import("@/lib/cv-cleanup.server");
      ({ files: filesDeleted } = await removeCompanyCvFiles(company.id));
    } catch (error) {
      setResponseStatus(500);
      throw new Error(
        `Company deletion failed at CV cleanup: ${error instanceof Error ? error.message : "Unknown storage error"}`,
      );
    }

    try {
      const customerIds: string[] = [];
      let offset = 0;
      while (true) {
        const { data: profiles, error } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("company_id", company.id)
          .eq("role", "customer")
          .range(offset, offset + 999);
        if (error) throw error;
        customerIds.push(...(profiles ?? []).map((profile) => profile.id));
        if (!profiles || profiles.length < 1000) break;
        offset += profiles.length;
      }
      for (const userId of customerIds) {
        const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
        if (error) throw error;
        usersDeleted += 1;
      }
    } catch (error) {
      setResponseStatus(500);
      throw new Error(
        `Company deletion failed at customer user removal (${usersDeleted} deleted): ${error instanceof Error ? error.message : "Unknown auth error"}`,
      );
    }

    const { data: deleted, error: deleteError } = await context.supabase
      .from("companies")
      .delete()
      .eq("id", company.id)
      .select("id")
      .maybeSingle();
    if (deleteError || !deleted) {
      setResponseStatus(500);
      throw new Error(
        `Company deletion failed at company row removal (${filesDeleted} CV files and ${usersDeleted} users deleted): ${deleteError?.message ?? "No company row was deleted"}`,
      );
    }
    return { companyId: company.id, companyName: company.name, filesDeleted, usersDeleted };
  });
