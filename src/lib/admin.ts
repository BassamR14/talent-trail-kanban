import { z } from "zod";

const editableProfileFields = {
  full_name: z.string().trim().min(1, "Full name is required").max(150),
  role: z.enum(["customer", "admin"]),
  company_id: z.string(),
};

function requireCustomerCompany(values: { role: "customer" | "admin"; company_id: string }, context: z.RefinementCtx) {
  if (values.role === "customer" && !values.company_id) {
    context.addIssue({ code: "custom", path: ["company_id"], message: "Choose a company for this customer" });
  }
}

export const createUserSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email").max(255),
    ...editableProfileFields,
    password: z.string().min(8, "Temporary password must be at least 8 characters").max(128),
  })
  .superRefine(requireCustomerCompany);

export const updateUserSchema = z
  .object({
    id: z.string().uuid("Invalid user"),
    ...editableProfileFields,
  })
  .superRefine(requireCustomerCompany);

export type CreateUserValues = z.infer<typeof createUserSchema>;
export type UpdateUserValues = z.infer<typeof updateUserSchema>;

export function companyIdForRole(role: "admin" | "customer", selectedCompanyId: string | null) {
  return role === "admin" ? selectedCompanyId ?? undefined : undefined;
}
