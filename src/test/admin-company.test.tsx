import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminCompanyProvider, ADMIN_COMPANY_STORAGE_KEY, useAdminCompany } from "@/lib/admin-company";

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ profile: { role: "admin" }, loading: false }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: [{ id: "company-1", name: "Acme", created_at: "", user_count: 0, job_count: 0 }],
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@/lib/ats", () => ({ companiesQuery: { queryKey: ["companies"] } }));

function Selection() {
  const { selectedCompanyId, selectCompany } = useAdminCompany();
  return <button onClick={() => selectCompany("company-1")}>Selected: {selectedCompanyId ?? "none"}</button>;
}

describe("admin company selection", () => {
  beforeEach(() => window.localStorage.clear());

  it("remembers the selected company when the provider is remounted", async () => {
    const first = render(<AdminCompanyProvider><Selection /></AdminCompanyProvider>);
    fireEvent.click(screen.getByRole("button"));
    expect(window.localStorage.getItem(ADMIN_COMPANY_STORAGE_KEY)).toBe("company-1");
    first.unmount();

    render(<AdminCompanyProvider><Selection /></AdminCompanyProvider>);
    await waitFor(() => expect(screen.getByRole("button")).toHaveTextContent("Selected: company-1"));
  });
});
