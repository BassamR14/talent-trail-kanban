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
import { companyIdForRole, createUserSchema, updateUserSchema } from "@/lib/admin";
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
