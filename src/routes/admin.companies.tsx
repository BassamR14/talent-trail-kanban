import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { filterAndSortCompanies, type CompanySort } from "@/lib/admin";
import { invalidateRelatedQueries } from "@/lib/ats";
import { useAdminCompany } from "@/lib/admin-company";
import { SearchInput } from "@/components/ats/SearchInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const headMeta = [
  { title: "Companies — Hirebase Admin" },
  { name: "description", content: "Manage customer companies and open their hiring pipelines." },
  { property: "og:title", content: "Companies — Hirebase Admin" },
  { property: "og:description", content: "Manage customer companies and open their hiring pipelines." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
];

export const Route = createFileRoute("/admin/companies")({
  ssr: false,
  head: () => ({ meta: headMeta }),
  component: CompaniesPage,
});

function CompaniesPage() {
  const { companies, companiesLoading, selectCompany } = useAdminCompany();
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<CompanySort>("newest");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const visibleCompanies = useMemo(
    () => filterAndSortCompanies(companies, search, sort),
    [companies, search, sort],
  );

  const create = useMutation({
    mutationFn: async (companyName: string) => {
      const { error } = await supabase.from("companies").insert({ name: companyName });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setError(null);
      void invalidateRelatedQueries(qc, "companies");
      toast.success("Company created");
    },
    onError: () => setError("Could not create the company. Please try again."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const companyName = name.trim();
    if (!companyName) return setError("Company name is required.");
    create.mutate(companyName);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Companies</h1>
        <p className="text-sm text-muted-foreground">Select a company to manage its jobs and pipeline.</p>
      </div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div className="min-w-56 flex-1 space-y-1.5">
          <Label htmlFor="company-name">New company</Label>
          <Input id="company-name" value={name} maxLength={150} onChange={(event) => setName(event.target.value)} placeholder="Company name" />
        </div>
        <Button type="submit" disabled={create.isPending}><Plus className="size-4" />{create.isPending ? "Creating…" : "Create company"}</Button>
        {error && <p className="w-full text-sm text-destructive">{error}</p>}
      </form>
      <div className="flex flex-wrap items-center gap-5">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search companies…"
          aria-label="Search companies"
          className="w-64"
        />
        <div className="flex items-center gap-3">
          <Label className="shrink-0">Sort</Label>
          <RadioGroup className="flex gap-4" value={sort} onValueChange={(value) => setSort(value as CompanySort)}>
            <div className="flex items-center gap-2"><RadioGroupItem value="newest" id="sort-newest" /><Label htmlFor="sort-newest">Date created</Label></div>
            <div className="flex items-center gap-2"><RadioGroupItem value="alphabetical" id="sort-alphabetical" /><Label htmlFor="sort-alphabetical">Alphabetical</Label></div>
          </RadioGroup>
        </div>
      </div>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Users</TableHead><TableHead>Jobs</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {companiesLoading ? (
              <TableRow><TableCell colSpan={4} className="text-muted-foreground">Loading…</TableCell></TableRow>
            ) : visibleCompanies.length === 0 ? (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-muted-foreground">{companies.length === 0 ? "No companies yet. Create your first one above." : "No matching companies."}</TableCell></TableRow>
            ) : (
              visibleCompanies.map((company) => (
                <TableRow key={company.id}>
                  <TableCell>
                    <Button variant="link" className="h-auto p-0 font-medium" onClick={() => { selectCompany(company.id); navigate({ to: "/board", search: { job: "", q: "" } }); }}>
                      {company.name}
                    </Button>
                  </TableCell>
                  <TableCell>{company.user_count}</TableCell>
                  <TableCell>{company.job_count}</TableCell>
                  <TableCell>{new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(company.created_at))}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
