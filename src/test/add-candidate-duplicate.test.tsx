import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

const JOB_ID = "00000000-0000-4000-8000-000000000001";
const COMPANY_ID = "00000000-0000-4000-8000-000000000002";
const CANDIDATE_ID = "00000000-0000-4000-8000-000000000003";

const candidates: { id: string; company_id: string; email: string }[] = [];
const applications: { id: string; candidate_id: string; job_id: string }[] = [];
let race: { id: string; company_id: string; email: string } | null = null;
let raceVisible = false;

function normalize(value: string) {
  return value.trim().toLowerCase();
}

const supabase = {
  from(table: string) {
    let mode: "select" | "insert" = "select";
    let values: Record<string, unknown> = {};
    let companyFilter: string | undefined;
    const builder: Record<string, unknown> = {
      select() {
        if (mode !== "insert") mode = "select";
        return builder;
      },
      insert(next: Record<string, unknown>) {
        mode = "insert";
        values = next;
        return builder;
      },
      eq(_column: string, value: string) {
        companyFilter = value;
        return builder;
      },
      order() {
        return builder;
      },
      range() {
        return builder;
      },
      single() {
        return Promise.resolve(execute());
      },
      then(resolve: (value: unknown) => void) {
        return Promise.resolve(execute()).then(resolve);
      },
    };

    function execute() {
      if (table === "candidates") {
        if (mode === "insert") {
          const email = String(values["email"]);
          const company = String(values["company_id"]);
          const clash =
            candidates.find(
              (c) => c.company_id === company && normalize(c.email) === normalize(email),
            ) ??
            (race && race.company_id === company && normalize(race.email) === normalize(email)
              ? race
              : null);
          if (clash && !candidates.some((c) => c.id === clash.id)) candidates.push(clash);
          raceVisible = true;
          if (clash) return { data: null, error: { code: "23505" } };
          const row = {
            id: `candidate-${candidates.length + 1}`,
            company_id: company,
            email,
          };
          candidates.push(row);
          return { data: { id: row.id }, error: null };
        }
        const rows = race && !raceVisible ? [] : candidates;
        return {
          data: rows
            .filter((c) => !companyFilter || c.company_id === companyFilter)
            .map((c) => ({ id: c.id, email: c.email })),
          error: null,
        };
      }
      if (table === "applications" && mode === "insert") {
        const clash = applications.some(
          (a) => a.candidate_id === values["candidate_id"] && a.job_id === values["job_id"],
        );
        if (clash) return { data: null, error: { code: "23505" } };
        const row = {
          id: `application-${applications.length + 1}`,
          candidate_id: String(values["candidate_id"]),
          job_id: String(values["job_id"]),
        };
        applications.push(row);
        return { data: { id: row.id }, error: null };
      }
      return { data: [], error: null };
    }

    return builder;
  },
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => supabase.from(table),
  },
}));
vi.mock("@/lib/apply.functions", () => ({ uploadApplicationCv: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AddCandidateDialog } from "@/components/ats/AddCandidateDialog";

function submitCandidate(email: string, onOpenChange = vi.fn()) {
  const job = {
    id: JOB_ID,
    company_id: COMPANY_ID,
    title: "Engineer",
    description: "",
    contact_name: "",
    contact_email: "",
    status: "open" as const,
    slug: "engineer",
    created_at: "",
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddCandidateDialog
        open
        onOpenChange={onOpenChange}
        jobs={[job]}
        defaultJobId={JOB_ID}
        companyId={COMPANY_ID}
      />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bassam" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Add candidate" }));
  return onOpenChange;
}

describe("adding a candidate when the email is already taken", () => {
  beforeEach(() => {
    candidates.length = 0;
    applications.length = 0;
    race = null;
    raceVisible = false;
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it("reuses the candidate created at the same moment instead of failing", async () => {
    race = { id: CANDIDATE_ID, company_id: COMPANY_ID, email: "bassam@test.com" };
    const onOpenChange = submitCandidate("  Bassam@Test.com  ");

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Existing candidate found, added to this job"),
    );
    expect(applications).toEqual([
      { id: "application-1", candidate_id: CANDIDATE_ID, job_id: JOB_ID },
    ]);
    expect(candidates).toEqual([
      { id: CANDIDATE_ID, company_id: COMPANY_ID, email: "bassam@test.com" },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("adds a brand-new candidate when the email is not taken", async () => {
    const onOpenChange = submitCandidate("new@example.com");

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Candidate added"));
    expect(candidates).toEqual([
      { id: "candidate-1", company_id: COMPANY_ID, email: "new@example.com" },
    ]);
    expect(applications).toEqual([
      { id: "application-1", candidate_id: "candidate-1", job_id: JOB_ID },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows the duplicate-job message when the candidate is already in this job", async () => {
    candidates.push({ id: CANDIDATE_ID, company_id: COMPANY_ID, email: "bassam@test.com" });
    applications.push({ id: "application-existing", candidate_id: CANDIDATE_ID, job_id: JOB_ID });
    submitCandidate("bassam@test.com");

    expect(await screen.findByText("This candidate has already applied to this job")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    expect(applications).toHaveLength(1);
  });
});
