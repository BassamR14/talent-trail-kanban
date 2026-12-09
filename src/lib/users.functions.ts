import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createUserSchema, setUserPasswordSchema } from "@/lib/admin";

export const createUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createUserSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: callerProfile, error: callerError } = await context.supabase
      .from("profiles")
      .select("role")
      .eq("id", context.userId)
      .maybeSingle();
    if (callerError) throw new Error("Could not verify permissions");
    if (callerProfile?.role !== "admin") {
      setResponseStatus(403);
      throw new Error("Forbidden: admin access required");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = data.role === "customer" ? data.company_id : null;
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name },
    });
    if (createError || !created.user) throw new Error(createError?.message ?? "Could not create user");

    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .upsert({ id: created.user.id, email: data.email, full_name: data.full_name, role: data.role, company_id: companyId });
    if (updateError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error("Could not set up the user profile");
    }

    return { id: created.user.id, email: data.email, full_name: data.full_name, role: data.role, company_id: companyId };
  });

export const setUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => setUserPasswordSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: callerProfile, error: callerError } = await context.supabase
      .from("profiles")
      .select("role")
      .eq("id", context.userId)
      .maybeSingle();
    if (callerError) throw new Error("Could not verify permissions");
    if (callerProfile?.role !== "admin") {
      setResponseStatus(403);
      throw new Error("Forbidden: admin access required");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { password: data.password });
    if (error) throw new Error("Could not set the user's password");
    return { success: true };
  });
