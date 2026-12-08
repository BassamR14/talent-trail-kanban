import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { filterAndSortCompanies, type CompanySort } from "@/lib/admin";
import { invalidateRelatedQueries, type Company } from "@/lib/ats";
import { deleteCompany, getCompanyDeletionPreview } from "@/lib/admin-deletion.functions";
import { useAdminCompany } from "@/lib/admin-company";
import { SearchInput } from "@/components/ats/SearchInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryState } from "@/components/ats/QueryState";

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
  const { companies, companiesLoading, companiesError, retryCompanies, selectCompany, selectedCompanyId, clearCompany } = useAdminCompany();
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<CompanySort>("newest");
  const [error, setError] = useState<string | null>(null);
  const [companyToDelete, setCompanyToDelete] = useState<Company | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const getDeletionPreview = useServerFn(getCompanyDeletionPreview);
  const deleteCompanyFn = useServerFn(deleteCompany);
  const deletionPreview = useQuery({
    queryKey: ["company-deletion-preview", companyToDelete?.id],
    enabled: companyToDelete !== null,
    queryFn: () => {
      if (!companyToDelete) throw new Error("No company selected");
      return getDeletionPreview({ data: { companyId: companyToDelete.id } });
    },
  });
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

  const remove = useMutation({
    mutationFn: async () => {
      if (!companyToDelete) throw new Error("No company selected");
      return deleteCompanyFn({ data: { companyId: companyToDelete.id, confirmName } });
    },
    onSuccess: (summary) => {
      if (selectedCompanyId === summary.companyId) clearCompany();
      setCompanyToDelete(null);
      setConfirmName("");
      void invalidateRelatedQueries(qc, "adminDeletion");
      toast.success(`Deleted ${summary.companyName}: ${summary.usersDeleted} users and ${summary.filesDeleted} CV files removed.`);
    },
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Could not delete the company."),
  });

  function startCompanyDeletion(company: Company) {
    setConfirmName("");
    setCompanyToDelete(company);
  }

  function closeCompanyDeletion(open: boolean) {
    if (!open && !remove.isPending) {
      setCompanyToDelete(null);
      setConfirmName("");
    }
  }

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
      <QueryState
        label="companies"
        loading={companiesLoading}
        error={companiesError}
        onRetry={retryCompanies}
        empty={visibleCompanies.length === 0}
        emptyState={<div className="rounded-lg border bg-card py-10 text-center text-sm text-muted-foreground">{companies.length === 0 ? "No companies yet. Create your first one above." : "No matching companies."}</div>}
        loadingState={<div className="space-y-3 rounded-lg border bg-card p-4">{[1, 2, 3].map((row) => <Skeleton key={row} className="h-7 w-full" />)}</div>}
      >
      <div className="space-y-3 lg:hidden">
        {visibleCompanies.map((company) => (
          <article key={company.id} className="rounded-lg border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 break-words font-semibold">{company.name}</h2>
              <Button variant="ghost" size="sm" className="shrink-0 text-destructive hover:text-destructive" onClick={() => startCompanyDeletion(company)}><Trash2 className="size-3.5" /> Delete</Button>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Users</dt><dd className="font-medium">{company.user_count}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Jobs</dt><dd className="font-medium">{company.job_count}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-muted-foreground">Created</dt><dd>{new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(company.created_at))}</dd></div>
            </dl>
            <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => { selectCompany(company.id); navigate({ to: "/board", search: { job: "", q: "" } }); }}>Open company workspace</Button>
          </article>
        ))}
      </div>
      <div className="hidden rounded-lg border bg-card lg:block">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Users</TableHead><TableHead>Jobs</TableHead><TableHead>Created</TableHead><TableHead className="w-px" /></TableRow></TableHeader>
          <TableBody>
            {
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
                  <TableCell className="text-right"><Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => startCompanyDeletion(company)}><Trash2 className="size-3.5" /> Delete</Button></TableCell>
                </TableRow>
              ))
            }
          </TableBody>
        </Table>
      </div>
      </QueryState>
      <Dialog open={companyToDelete !== null} onOpenChange={closeCompanyDeletion}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {deletionPreview.data?.companyName ?? companyToDelete?.name ?? "company"}?</DialogTitle></DialogHeader>
          {deletionPreview.isLoading ? (
            <div className="space-y-3"><Skeleton className="h-5 w-full" /><Skeleton className="h-5 w-3/4" /></div>
          ) : deletionPreview.error ? (
            <p className="text-sm text-destructive">Could not load deletion counts: {deletionPreview.error.message}</p>
          ) : deletionPreview.data && (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>This permanently removes the company and cascades its jobs, candidates, applications, and events.</p>
              <ul className="grid grid-cols-2 gap-2 rounded-md bg-muted p-3">
                <li>Users: <strong className="text-foreground">{deletionPreview.data.users}</strong></li>
                <li>Jobs: <strong className="text-foreground">{deletionPreview.data.jobs}</strong></li>
                <li>Candidates: <strong className="text-foreground">{deletionPreview.data.candidates}</strong></li>
                <li>CV files: <strong className="text-foreground">{deletionPreview.data.cvFiles}</strong></li>
              </ul>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-company-name">Type <strong className="text-foreground">{deletionPreview.data.companyName}</strong> to confirm</Label>
                <Input id="confirm-company-name" value={confirmName} onChange={(event) => setConfirmName(event.target.value)} autoComplete="off" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => closeCompanyDeletion(false)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={remove.isPending || !deletionPreview.data || confirmName !== deletionPreview.data.companyName} onClick={() => remove.mutate()}>{remove.isPending ? "Deleting…" : "Delete company"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
