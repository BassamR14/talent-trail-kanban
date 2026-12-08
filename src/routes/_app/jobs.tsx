import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Copy, ExternalLink, Pencil, Plus, UserPlus } from "lucide-react";
import { jobsQuery, publicApplyUrl, type Job } from "@/lib/ats";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { companyIdForRole } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AddCandidateDialog } from "@/components/ats/AddCandidateDialog";
import { JobFormDialog } from "@/components/ats/JobFormDialog";
import { toast } from "sonner";
import { QueryState } from "@/components/ats/QueryState";

export const Route = createFileRoute("/_app/jobs")({
  head: () => ({ meta: [
    { title: "Jobs — Hirebase" },
    { name: "description", content: "Create and manage your company's open and closed jobs." },
    { property: "og:title", content: "Jobs — Hirebase" },
    { property: "og:description", content: "Create and manage your company's open and closed jobs." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: JobsPage,
});

function JobsPage() {
  const { profile } = useAuth();
  const { selectedCompanyId } = useAdminCompany();
  const companyId = companyIdForRole(profile?.role ?? "customer", selectedCompanyId);
  const jobsResult = useQuery(jobsQuery(companyId));
  const jobs = jobsResult.data ?? [];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Job | null>(null);
  const [addCandidateJobId, setAddCandidateJobId] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Jobs</h1>
          <p className="text-sm text-muted-foreground">{jobs.length} {jobs.length === 1 ? "position" : "positions"}</p>
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="size-4" /> New job</Button>
      </div>
      <QueryState
        label="jobs"
        loading={jobsResult.isLoading}
        error={jobsResult.error}
        onRetry={() => void jobsResult.refetch()}
        empty={jobs.length === 0}
        emptyState={<div className="rounded-lg border bg-card py-10 text-center text-sm text-muted-foreground">No jobs yet. Create your first one.</div>}
        loadingState={<div className="space-y-3 rounded-lg border bg-card p-4"><div className="space-y-3">{[1, 2, 3].map((row) => <div key={row} className="flex gap-3"><div className="h-5 flex-1 animate-pulse rounded bg-primary/10" /><div className="h-5 w-24 animate-pulse rounded bg-primary/10" /></div>)}</div></div>}
      >
      <div className="space-y-3 lg:hidden">
        {jobs.map((j) => (
          <article key={j.id} className="rounded-lg border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <Link to="/board" search={{ job: j.id, q: "" }} className="min-w-0 break-words font-semibold hover:underline">{j.title}</Link>
              <Badge variant={j.status === "open" ? "default" : "secondary"}>{j.status === "open" ? "Open" : "Closed"}</Badge>
            </div>
            <div className="mt-3 space-y-1 text-sm text-muted-foreground">
              <p>{j.contact_name || "No contact name"}</p>
              {j.contact_email && <p className="break-all">{j.contact_email}</p>}
              <div className="flex min-w-0 items-center gap-1 pt-1">
                <a href={`/apply/${j.slug}`} target="_blank" rel="noreferrer" className="min-w-0 truncate font-mono text-xs hover:text-foreground hover:underline">/apply/{j.slug}</a>
                <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Copy apply link for ${j.title}`} onClick={() => {
                  navigator.clipboard.writeText(publicApplyUrl(j.slug, window.location.origin)).then(() => toast.success("Link copied"), () => toast.error("Could not copy the link"));
                }}><Copy className="size-3.5" /></Button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
              <Button variant="outline" size="sm" disabled={j.status !== "open"} onClick={() => setAddCandidateJobId(j.id)}><UserPlus className="size-3.5" /> Add candidate</Button>
              <Button variant="outline" size="sm" onClick={() => { setEditing(j); setOpen(true); }}><Pencil className="size-3.5" /> Edit job</Button>
            </div>
          </article>
        ))}
      </div>
      <div className="hidden rounded-lg border bg-card lg:block">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Title</TableHead><TableHead>Contact</TableHead><TableHead>Status</TableHead><TableHead>Public link</TableHead><TableHead className="w-px whitespace-nowrap" /></TableRow>
          </TableHeader>
          <TableBody>
            {
              jobs.map((j) => (
                <TableRow key={j.id}>
                  <TableCell className="font-medium">
                    <Link to="/board" search={{ job: j.id, q: "" }} className="hover:underline">{j.title}</Link>
                  </TableCell>
                  <TableCell className="text-sm"><div>{j.contact_name || "—"}</div><div className="text-muted-foreground">{j.contact_email}</div></TableCell>
                  <TableCell><Badge variant={j.status === "open" ? "default" : "secondary"}>{j.status === "open" ? "Open" : "Closed"}</Badge></TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <a href={`/apply/${j.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground hover:underline">/apply/{j.slug}<ExternalLink className="size-3" /></a>
                      <Button variant="ghost" size="icon" className="size-7" aria-label="Copy link" onClick={() => {
                        navigator.clipboard.writeText(publicApplyUrl(j.slug, window.location.origin)).then(() => toast.success("Link copied"), () => toast.error("Could not copy the link"));
                      }}><Copy className="size-3.5" /></Button>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Button variant="ghost" size="sm" disabled={j.status !== "open"} onClick={() => setAddCandidateJobId(j.id)}><UserPlus className="size-3.5" /> Add candidate</Button>
                      <Button variant="ghost" size="sm" onClick={() => { setEditing(j); setOpen(true); }}><Pencil className="size-3.5" /> Edit</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            }
          </TableBody>
        </Table>
      </div>
      </QueryState>
      <JobFormDialog open={open} onOpenChange={setOpen} job={editing} companyId={companyId} />
      <AddCandidateDialog
        open={addCandidateJobId !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setAddCandidateJobId(null);
        }}
        jobs={jobs}
        defaultJobId={addCandidateJobId ?? ""}
        companyId={companyId}
      />
    </div>
  );
}
