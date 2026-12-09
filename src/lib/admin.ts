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

export const setUserPasswordSchema = z.object({
  userId: z.string().uuid("Invalid user"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128, "Password must be at most 128 characters"),
});

export type CreateUserValues = z.infer<typeof createUserSchema>;
export type UpdateUserValues = z.infer<typeof updateUserSchema>;
export type SetUserPasswordValues = z.infer<typeof setUserPasswordSchema>;

export function companyIdForRole(role: "admin" | "customer", selectedCompanyId: string | null) {
  return role === "admin" ? selectedCompanyId ?? undefined : undefined;
}

export type FilterableUser = {
  full_name: string | null;
  email: string | null;
  role: "admin" | "customer";
  company_id: string | null;
};

export function filterUsers<T extends FilterableUser>(
  users: T[],
  search: string,
  roleFilter: "all" | "admin" | "customer",
  companyFilter: string,
): T[] {
  const term = search.trim().toLowerCase();
  return users.filter((user) => {
    if (term) {
      const name = (user.full_name ?? "").toLowerCase();
      const email = (user.email ?? "").toLowerCase();
      if (!name.includes(term) && !email.includes(term)) return false;
    }
    if (roleFilter !== "all" && user.role !== roleFilter) return false;
    if (companyFilter !== "all" && user.company_id !== companyFilter) return false;
    return true;
  });
}

export type CompanySort = "newest" | "alphabetical";

export function filterAndSortCompanies<T extends { name: string; created_at: string }>(
  companies: T[],
  search: string,
  sort: CompanySort,
): T[] {
  const term = search.trim().toLowerCase();
  const filtered = term ? companies.filter((company) => company.name.toLowerCase().includes(term)) : [...companies];
  return filtered.sort((a, b) =>
    sort === "alphabetical"
      ? a.name.localeCompare(b.name)
      : new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}
