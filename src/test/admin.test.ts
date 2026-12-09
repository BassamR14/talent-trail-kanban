import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const order = vi.fn().mockResolvedValue({ data: [], error: null });
  const eq = vi.fn();
  const select = vi.fn();
  const from = vi.fn(() => {
    const chain = { order, eq, select };
    select.mockReturnValue(chain);
    eq.mockReturnValue(chain);
    return chain;
  });
  return { from, select, eq, order };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
import { companyIdForRole, createUserSchema, filterAndSortCompanies, filterUsers, setUserPasswordSchema, updateUserSchema } from "@/lib/admin";
import { applicationsQuery, jobsQuery } from "@/lib/ats";

const validUser = { email: "jane@example.com", full_name: "Jane Doe", password: "temporary-pass", company_id: "company-1" };

beforeEach(() => {
  mocks.from.mockClear();
  mocks.select.mockClear();
  mocks.eq.mockClear();
  mocks.order.mockClear();
});

describe("admin company scope", () => {
  it("passes the selected company explicitly for admin creates", () => {
    expect(companyIdForRole("admin", "company-1")).toBe("company-1");
  });

  it("does not pass a company for customer creates so the database default applies", () => {
    expect(companyIdForRole("customer", null)).toBeUndefined();
  });

  it("filters jobs by the selected company", async () => {
    await jobsQuery("company-1").queryFn();
    expect(mocks.eq).toHaveBeenCalledWith("company_id", "company-1");
  });

  it("filters applications through each job's company", async () => {
    await applicationsQuery("company-1").queryFn();
    expect(mocks.eq).toHaveBeenCalledWith("job.company_id", "company-1");
  });

  it("separates cached jobs and applications by selected company", () => {
    expect(jobsQuery("company-1").queryKey).not.toEqual(jobsQuery("company-2").queryKey);
    expect(applicationsQuery("company-1").queryKey).not.toEqual(applicationsQuery("company-2").queryKey);
  });
});

describe("create user rules", () => {
  it("requires a company for a customer", () => {
    expect(createUserSchema.safeParse({ ...validUser, role: "customer", company_id: "" }).success).toBe(false);
  });

  it("allows an admin without a company", () => {
    expect(createUserSchema.safeParse({ ...validUser, role: "admin", company_id: "" }).success).toBe(true);
  });

  it("rejects an explicitly empty customer company", () => {
    const parsed = createUserSchema.safeParse({ ...validUser, role: "customer", company_id: "" });
    expect(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join("."))).toContain("company_id");
  });
});

describe("update user rules", () => {
  const userId = "00000000-0000-4000-8000-000000000001";

  it("allows updating a customer with a company", () => {
    expect(updateUserSchema.safeParse({ id: userId, full_name: "Jane Doe", role: "customer", company_id: "company-1" }).success).toBe(true);
  });

  it("allows updating an admin without a company", () => {
    expect(updateUserSchema.safeParse({ id: userId, full_name: "Jane Doe", role: "admin", company_id: "" }).success).toBe(true);
  });

  it("requires a company when updating to customer", () => {
    expect(updateUserSchema.safeParse({ id: userId, full_name: "Jane Doe", role: "customer", company_id: "" }).success).toBe(false);
  });
});

describe("set user password rules", () => {
  const userId = "00000000-0000-4000-8000-000000000001";

  it("accepts passwords from 8 through 128 characters", () => {
    expect(setUserPasswordSchema.safeParse({ userId, password: "12345678" }).success).toBe(true);
    expect(setUserPasswordSchema.safeParse({ userId, password: "p".repeat(128) }).success).toBe(true);
  });

  it("rejects passwords outside the allowed length and invalid user ids", () => {
    expect(setUserPasswordSchema.safeParse({ userId, password: "short" }).success).toBe(false);
    expect(setUserPasswordSchema.safeParse({ userId, password: "p".repeat(129) }).success).toBe(false);
    expect(setUserPasswordSchema.safeParse({ userId: "invalid", password: "12345678" }).success).toBe(false);
  });
});

describe("filterUsers", () => {
  const users = [
    { id: "1", full_name: "Alice Admin", email: "alice@hirebase.io", role: "admin" as const, company_id: null },
    { id: "2", full_name: "Bob Builder", email: "bob@acme.com", role: "customer" as const, company_id: "c1" },
    { id: "3", full_name: "Carol Client", email: "carol@globex.com", role: "customer" as const, company_id: "c2" },
  ];

  it("matches name or email case-insensitively", () => {
    expect(filterUsers(users, "alice", "all", "all").map((u) => u.id)).toEqual(["1"]);
    expect(filterUsers(users, "ACME.COM", "all", "all").map((u) => u.id)).toEqual(["2"]);
  });

  it("filters by role", () => {
    expect(filterUsers(users, "", "admin", "all").map((u) => u.id)).toEqual(["1"]);
    expect(filterUsers(users, "", "customer", "all").map((u) => u.id)).toEqual(["2", "3"]);
  });

  it("filters by company", () => {
    expect(filterUsers(users, "", "all", "c2").map((u) => u.id)).toEqual(["3"]);
  });

  it("combines search, role, and company filters", () => {
    expect(filterUsers(users, "bob", "customer", "c1").map((u) => u.id)).toEqual(["2"]);
    expect(filterUsers(users, "bob", "admin", "c1")).toEqual([]);
  });
});

describe("filterAndSortCompanies", () => {
  const companies = [
    { id: "1", name: "Zeta Corp", created_at: "2026-01-01T00:00:00Z" },
    { id: "2", name: "Acme Inc", created_at: "2026-01-03T00:00:00Z" },
    { id: "3", name: "Beta LLC", created_at: "2026-01-02T00:00:00Z" },
  ];

  it("sorts newest first by default", () => {
    expect(filterAndSortCompanies(companies, "", "newest").map((c) => c.id)).toEqual(["2", "3", "1"]);
  });

  it("sorts alphabetically by name", () => {
    expect(filterAndSortCompanies(companies, "", "alphabetical").map((c) => c.name)).toEqual(["Acme Inc", "Beta LLC", "Zeta Corp"]);
  });

  it("filters by company name case-insensitively", () => {
    expect(filterAndSortCompanies(companies, "beta", "newest").map((c) => c.id)).toEqual(["3"]);
  });
});
