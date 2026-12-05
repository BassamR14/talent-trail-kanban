import { z } from "zod";

export const createUserSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email").max(255),
    full_name: z.string().trim().min(1, "Full name is required").max(150),
    password: z.string().min(8, "Temporary password must be at least 8 characters").max(128),
    role: z.enum(["customer", "admin"]),
    company_id: z.string(),
  })
  .superRefine((values, context) => {
    if (values.role === "customer" && !values.company_id) {
      context.addIssue({ code: "custom", path: ["company_id"], message: "Choose a company for this customer" });
    }
  });

export type CreateUserValues = z.infer<typeof createUserSchema>;

export function companyIdForRole(role: "admin" | "customer", selectedCompanyId: string | null) {
  return role === "admin" ? selectedCompanyId ?? undefined : undefined;
}
