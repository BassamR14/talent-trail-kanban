import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { useServerFn } from "@tanstack/react-start";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Download, Github, Linkedin, LoaderCircle, Paperclip, Plus, Search, Trash2, Upload } from "lucide-react";
import { strToU8, zipSync } from "fflate";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  applicationEventsQuery,
  applicationsQuery,
  buildCandidateExport,
  eventActor,
  eventDescription,
  getCvUrl,
  filterApplications,
  invalidateRelatedQueries,
  candidatePhoneHref,
  isValidCandidatePhone,
  jobsQuery,
  relativeTime,
  safeCandidateExportName,
  STAGES,
  STAGE_LABELS,
  type ApplicationRow,
  type CandidateExportInput,
  type Stage,
} from "@/lib/ats";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AddCandidateDialog } from "@/components/ats/AddCandidateDialog";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { companyIdForRole } from "@/lib/admin";
import { uploadApplicationCv } from "@/lib/apply.functions";
import { deleteApplication, deleteCandidate } from "@/lib/candidates.functions";
import { cvError } from "@/lib/apply";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QueryState } from "@/components/ats/QueryState";
import { Skeleton } from "@/components/ui/skeleton";

const searchSchema = z.object({
  job: fallback(z.string(), "").default(""),
  q: fallback(z.string(), "").default(""),
  application: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/_app/board")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({ meta: [
    { title: "Pipeline — Hirebase" },
    { name: "description", content: "Move candidates through your company's hiring pipeline." },
    { property: "og:title", content: "Pipeline — Hirebase" },
    { property: "og:description", content: "Move candidates through your company's hiring pipeline." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: BoardPage,
});

const ACTIVE: Stage[] = ["applied", "screening", "interview", "offer", "hired"];

function BoardPage() {
  const { job, q, application } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const { profile } = useAuth();
  const { selectedCompanyId } = useAdminCompany();
  const companyId = companyIdForRole(profile?.role ?? "customer", selectedCompanyId);
  const applicationOptions = applicationsQuery(companyId);
  const jobsResult = useQuery(jobsQuery(companyId));
  const jobs = jobsResult.data ?? [];
  const openJobs = jobs.filter((candidateJob) => candidateJob.status === "open");
  const appsResult = useQuery(applicationOptions);
  const apps = useMemo(() => appsResult.data ?? [], [appsResult.data]);
  const [addOpen, setAddOpen] = useState(false);
  const [rejectedOpen, setRejectedOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [pendingRejection, setPendingRejection] = useState<{ id: string } | null>(null);
  const [movingIds, setMovingIds] = useState<Set<string>>(() => new Set());
  const movingIdsRef = useRef(new Set<string>());
  const [rejectionPreset, setRejectionPreset] = useState("Not enough experience");
  const [rejectionText, setRejectionText] = useState("");
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  const visible = useMemo(() => filterApplications(apps, job, q), [apps, job, q]);
  const activeApp = useMemo(() => (activeId ? apps.find((a) => a.id === activeId) ?? null : null), [apps, activeId]);
  const selectedApp = apps.find((a) => a.id === application) ?? null;
  const applicationResolved = !application || (!appsResult.isLoading && !appsResult.isError);
  const invalidApplication = applicationResolved && !!application && !selectedApp;
  useEffect(() => {
    if (invalidApplication) {
      setNotice("That application is unavailable.");
      void navigate({ to: ".", search: (p) => ({ ...p, application: "" }), replace: true });
    }
  }, [invalidApplication, navigate]);
  const byStage = useMemo(() => {
    const m = Object.fromEntries(STAGES.map((s) => [s, [] as ApplicationRow[]])) as Record<Stage, ApplicationRow[]>;
    visible.forEach((a) => m[a.stage].push(a));
    return m;
  }, [visible]);

  const move = useMutation({
    mutationFn: async ({ id, stage, rejectionReason }: { id: string; stage: Stage; rejectionReason?: string | null }) => {
      const { error } = await supabase.from("applications").update({ stage, rejection_reason: rejectionReason ?? null }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, stage, rejectionReason }) => {
      await qc.cancelQueries({ queryKey: applicationOptions.queryKey });
      const previousApplication = qc.getQueryData<ApplicationRow[]>(applicationOptions.queryKey)?.find((applicationRow) => applicationRow.id === id);
      qc.setQueryData<ApplicationRow[]>(applicationOptions.queryKey, (old) => old?.map((a) => (a.id === id ? { ...a, stage, rejection_reason: rejectionReason ?? null, stage_changed_at: new Date().toISOString() } : a)));
      return { previousApplication };
    },
    onError: (_e, variables, ctx) => {
      if (ctx?.previousApplication) {
        qc.setQueryData<ApplicationRow[]>(applicationOptions.queryKey, (old) =>
          old?.map((applicationRow) => applicationRow.id === variables.id ? ctx.previousApplication! : applicationRow),
        );
      }
      toast.error("Could not move the candidate.");
    },
    onSettled: async (_data, _error, variables) => {
      try {
        await invalidateRelatedQueries(qc, "applications");
      } finally {
        movingIdsRef.current.delete(variables.id);
        setMovingIds(new Set(movingIdsRef.current));
      }
    },
  });

  function commitStageMove(id: string, stage: Stage, rejectionReason: string | null) {
    if (movingIdsRef.current.has(id)) return;
    movingIdsRef.current.add(id);
    setMovingIds(new Set(movingIdsRef.current));
    move.mutate({ id, stage, rejectionReason });
  }

  function requestStageMove(id: string, stage: Stage) {
    if (movingIdsRef.current.has(id)) return;
    const app = apps.find((candidate) => candidate.id === id);
    if (!app || app.stage === stage) return;
    if (stage === "rejected") {
      setPendingRejection({ id });
      setRejectionPreset("Not enough experience");
      setRejectionText("");
      return;
    }
    commitStageMove(id, stage, null);
  }

  function confirmRejection() {
    if (!pendingRejection) return;
    const reason = rejectionPreset === "Other" ? rejectionText.trim() || "Other" : rejectionText.trim() ? `${rejectionPreset}: ${rejectionText.trim()}` : rejectionPreset;
    commitStageMove(pendingRejection.id, "rejected", reason);
    setPendingRejection(null);
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const stage = e.over?.id as Stage | undefined;
    const app = apps.find((a) => a.id === e.active.id);
    if (stage && app && app.stage !== stage) requestStageMove(app.id, stage);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold tracking-tight">Pipeline</h1>
        <Select value={job || "all"} disabled={jobsResult.isLoading || jobsResult.isError || jobs.length === 0} onValueChange={(v) => navigate({ to: ".", search: (p) => ({ ...p, job: v === "all" ? "" : v }), replace: true })}>
          <SelectTrigger className="h-9 w-56" aria-label="Filter by job"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All jobs</SelectItem>
            {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search candidates" placeholder="Search candidate…" className="h-9 w-56 pl-8" value={q} onChange={(e) => navigate({ to: ".", search: (p) => ({ ...p, q: e.target.value }), replace: true })} />
        </div>
        <Button onClick={() => setAddOpen(true)} disabled={jobsResult.isLoading || jobsResult.isError || openJobs.length === 0}><Plus className="size-4" /> Add candidate</Button>
      </div>
      <QueryState
        label="jobs"
        loading={jobsResult.isLoading}
        error={jobsResult.error}
        onRetry={() => void jobsResult.refetch()}
        loadingState={<p className="text-xs text-muted-foreground" role="status">Loading jobs for the filter and add-candidate form…</p>}
      >
        {openJobs.length === 0 && <p className="text-xs text-muted-foreground">There are no open jobs, so adding a candidate is unavailable.</p>}
      </QueryState>

      <QueryState
        label="pipeline candidates"
        loading={appsResult.isLoading}
        error={appsResult.error}
        onRetry={() => void appsResult.refetch()}
        empty={apps.length === 0}
        emptyState={<div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">No candidates in the pipeline yet. Add a candidate or share an open job&apos;s application link.</div>}
        loadingState={<div className="flex h-[calc(100dvh-13rem)] min-h-80 snap-x snap-mandatory gap-3 overflow-x-auto px-[7.5vw] pb-2" role="status" aria-label="Loading pipeline">{STAGES.map((stage) => <div key={stage} className="w-[85vw] max-w-[32rem] shrink-0 snap-center space-y-3 rounded-lg border bg-muted/40 p-3 lg:w-64 lg:max-w-none"><Skeleton className="h-5 w-24" /><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /></div>)}</div>}
      >
        <DndContext
          sensors={sensors}
          autoScroll={{ layoutShiftCompensation: false, canScroll: (el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth }}
          onDragStart={onDragStart}
          onDragCancel={() => setActiveId(null)}
          onDragEnd={onDragEnd}
        >
          <div className={cn("flex h-[calc(100dvh-13rem)] min-h-80 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-[7.5vw] pb-2 lg:h-auto lg:min-h-0 lg:snap-none lg:overflow-x-visible lg:px-0", activeId && "snap-none")}>
            {ACTIVE.map((s) => <Column key={s} stage={s} items={byStage[s]} movingIds={movingIds} onOpen={(id) => { setNotice(""); void navigate({ to: ".", search: (p) => ({ ...p, application: id }) }); }} />)}
            <Column stage="rejected" items={byStage.rejected} movingIds={movingIds} collapsed={!rejectedOpen} onToggleCollapsed={() => setRejectedOpen((open) => !open)} onOpen={(id) => { setNotice(""); void navigate({ to: ".", search: (p) => ({ ...p, application: id }) }); }} />
          </div>
          <DragOverlay dropAnimation={null}>{activeApp ? <CardBody app={activeApp} overlay /> : null}</DragOverlay>
        </DndContext>
      </QueryState>
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      <AddCandidateDialog open={addOpen && !jobsResult.isError && !jobsResult.isLoading} onOpenChange={setAddOpen} jobs={jobsResult.isError ? [] : openJobs} defaultJobId={job || ""} companyId={companyId} />
      <CandidatePanel app={selectedApp} candidateApplications={selectedApp ? apps.filter((candidate) => candidate.candidate.id === selectedApp.candidate.id) : []} open={!!selectedApp} onOpenChange={(open) => { if (!open) void navigate({ to: ".", search: (p) => ({ ...p, application: "" }), replace: true }); }} move={requestStageMove} isMoving={selectedApp ? movingIds.has(selectedApp.id) : false} />
      <Dialog open={!!pendingRejection} onOpenChange={(open) => { if (!open) setPendingRejection(null); }}><DialogContent><DialogHeader><DialogTitle>Reason for rejection</DialogTitle></DialogHeader><div className="space-y-3"><Select value={rejectionPreset} onValueChange={setRejectionPreset}><SelectTrigger aria-label="Rejection reason"><SelectValue /></SelectTrigger><SelectContent>{["Not enough experience", "Not a culture fit", "Candidate withdrew", "Position filled", "Other"].map((reason) => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}</SelectContent></Select><Textarea value={rejectionText} onChange={(e) => setRejectionText(e.target.value)} placeholder="Optional details" rows={3} /></div><DialogFooter><Button type="button" variant="outline" onClick={() => setPendingRejection(null)}>Cancel</Button><Button type="button" variant="default" onClick={confirmRejection} disabled={move.isPending || (pendingRejection ? movingIds.has(pendingRejection.id) : false)}>Move to Rejected</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}
function Column({ stage, items, movingIds, collapsed = false, onToggleCollapsed, onOpen }: { stage: Stage; items: ApplicationRow[]; movingIds: Set<string>; collapsed?: boolean; onToggleCollapsed?: () => void; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section ref={setNodeRef} data-testid={`column-${stage}`} className={cn("flex h-full w-[85vw] max-w-[32rem] shrink-0 snap-center flex-col rounded-lg border bg-muted/60 transition-colors lg:h-auto lg:w-auto lg:max-w-none lg:min-w-0 lg:flex-1", collapsed && "lg:w-10 lg:flex-none lg:overflow-hidden", isOver && "border-primary bg-accent")}>
      <header className={cn("sticky top-0 z-10 flex items-center gap-2 rounded-t-lg bg-muted/95 px-3 py-2 backdrop-blur lg:static", collapsed && "lg:flex-col lg:px-1")}>
        <h2 className={cn("text-xs font-semibold uppercase tracking-wide text-muted-foreground", collapsed && "lg:hidden")}>{STAGE_LABELS[stage]}</h2>
        <span className={cn("rounded-full bg-background px-1.5 text-xs font-medium text-muted-foreground", collapsed && "lg:hidden")}>{items.length}</span>
        {collapsed && <span className="hidden text-xs font-semibold uppercase tracking-wide text-muted-foreground [writing-mode:vertical-rl] lg:block">{STAGE_LABELS[stage]} · {items.length}</span>}
        {onToggleCollapsed && <Button variant="ghost" size="icon" className={cn("ml-auto hidden size-6 lg:flex", collapsed && "lg:ml-0")} onClick={onToggleCollapsed} aria-label={collapsed ? "Expand Rejected" : "Collapse Rejected"}>{collapsed ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}</Button>}
      </header>
      <div className={cn("flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 lg:min-h-32 lg:overflow-visible", collapsed && "lg:hidden")}>
        {items.map((a) => <Card key={a.id} app={a} onOpen={onOpen} movePending={movingIds.has(a.id)} />)}
      </div>
    </section>
  );
}

function Card({ app, onOpen, movePending }: { app: ApplicationRow; onOpen: (id: string) => void; movePending: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: app.id, disabled: movePending });
  const clickStarted = useRef<{ x: number; y: number } | null>(null);
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="button" tabIndex={0} aria-label={`Open ${app.candidate.name}`}
      onPointerDown={(e) => { clickStarted.current = { x: e.clientX, y: e.clientY }; listeners?.["onPointerDown"]?.(e); }}
      onPointerUp={(e) => { const p = clickStarted.current; clickStarted.current = null; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) onOpen(app.id); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(app.id); } }}
      className={cn("cursor-pointer touch-manipulation rounded-md border bg-card p-2.5 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", isDragging && "opacity-40", movePending && "cursor-wait opacity-70")}
    >
      <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className="truncate font-medium">{app.candidate.name}</p><p className="truncate text-xs text-primary">{app.job.title}</p></div><div className="flex shrink-0 items-center gap-1.5 text-muted-foreground">{app.cv_path && <Paperclip aria-label="CV attached" className="size-3.5" />}{app.candidate.linkedin_url && <Linkedin aria-label="LinkedIn profile" className="size-3.5" />}{app.candidate.github_url && <Github aria-label="GitHub profile" className="size-3.5" />}</div></div>
      <div className="mt-1 flex items-center justify-between gap-2">{app.stage !== "hired" && app.stage !== "rejected" ? <span className={cn("inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-medium", daysInStage(app.stage_changed_at) >= 30 ? "bg-destructive/10 text-destructive" : daysInStage(app.stage_changed_at) >= 14 ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground")}>{daysInStage(app.stage_changed_at)}d</span> : <span />}{movePending && <span role="status" className="text-[10px] text-muted-foreground">Saving…</span>}</div>
    </article>
  );
}

function daysInStage(changedAt: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(changedAt).getTime()) / 86_400_000));
}

function CardBody({ app, overlay = false }: { app: ApplicationRow; overlay?: boolean }) {
  return (
    <article className={cn("rounded-md border bg-card p-2.5 text-sm shadow-xs", overlay && "cursor-grabbing shadow-lg")}>
      <div><p className="font-medium">{app.candidate.name}</p><p className="text-xs text-primary">{app.job.title}</p></div>
    </article>
  );
}

function CandidatePanel({ app, candidateApplications, open, onOpenChange, move, isMoving }: { app: ApplicationRow | null; candidateApplications: ApplicationRow[]; open: boolean; onOpenChange: (open: boolean) => void; move: (id: string, stage: Stage) => void; isMoving: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const qc = useQueryClient();
  const uploadCv = useServerFn(uploadApplicationCv);
  const deleteCandidateFn = useServerFn(deleteCandidate);
  const deleteApplicationFn = useServerFn(deleteApplication);
  const [confirmDelete, setConfirmDelete] = useState<"all" | "job" | null>(null);
  const eventOptions = applicationEventsQuery(app?.id ?? "");
  const { data: events = [], isLoading: eventsLoading, isError: eventsError } = useQuery({ ...eventOptions, enabled: !!app });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const fileError = cvError(file);
      if (fileError) throw new Error(fileError);
      if (!app) throw new Error("No application selected.");
      const formData = new FormData();
      formData.set("application_id", app.id);
      formData.set("cv", file);
      await uploadCv({ data: formData });
    },
    onSuccess: () => {
      void invalidateRelatedQueries(qc, "applications");
      toast.success("CV uploaded");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not upload the CV."),
  });

  const save = useMutation({ mutationFn: async (fields: { name: string; email: string; phone: string; linkedin_url: string; github_url: string; notes: string }) => {
    if (!app) return;
    if (!isValidCandidatePhone(fields.phone)) throw new Error("Enter a valid phone number");
    const { error } = await supabase.from("candidates").update({ ...fields, phone: fields.phone.trim() || null, linkedin_url: fields.linkedin_url || null, github_url: fields.github_url || null, notes: fields.notes || null }).eq("id", app.candidate.id);
    if (error) throw error;
  }, onSuccess: () => { void invalidateRelatedQueries(qc, "applications"); setEditing(false); toast.success("Candidate updated"); }, onError: () => toast.error("Could not update the candidate.") });
  const removeCandidate = useMutation({
    mutationFn: () => {
      if (!app) throw new Error("No candidate selected.");
      return deleteCandidateFn({ data: { candidateId: app.candidate.id } });
    },
    onSuccess: (result) => {
      setConfirmDelete(null);
      onOpenChange(false);
      void invalidateRelatedQueries(qc, "applications");
      toast.success(`Candidate deleted from all jobs (${result.applications} ${result.applications === 1 ? "application" : "applications"}, ${result.files} ${result.files === 1 ? "CV file" : "CV files"}).`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not delete the candidate."),
  });
  const removeApplication = useMutation({
    mutationFn: () => {
      if (!app) throw new Error("No application selected.");
      return deleteApplicationFn({ data: { applicationId: app.id } });
    },
    onSuccess: (result) => {
      setConfirmDelete(null);
      onOpenChange(false);
      void invalidateRelatedQueries(qc, "applications");
      toast.success(result.candidateDeleted ? "Application removed and candidate deleted." : "Candidate removed from this job.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not remove the application."),
  });
  const cvCount = candidateApplications.filter((application) => application.cv_path).length;
  const jobTitles = [...new Set(candidateApplications.map((application) => application.job.title))];
  const lastApplication = candidateApplications.length === 1;
  function confirmDeletion() {
    if (confirmDelete === "all") removeCandidate.mutate();
    if (confirmDelete === "job") removeApplication.mutate();
  }
  async function exportCandidateData() {
    if (!app) return;
    setExporting(true);
    try {
      const { data: candidate, error: candidateError } = await supabase
        .from("candidates")
        .select("id,name,email,linkedin_url,github_url,phone,notes,created_at")
        .eq("id", app.candidate.id)
        .maybeSingle();
      if (candidateError || !candidate) {
        toast.error("Candidate not found");
        return;
      }

      const { data: applicationData, error: applicationsError } = await supabase
        .from("applications")
        .select("id,stage,rejection_reason,created_at,stage_changed_at,cv_path,job:jobs!inner(title,company:companies(name))")
        .eq("candidate_id", candidate.id)
        .order("created_at", { ascending: false });
      if (applicationsError) throw applicationsError;

      const applicationRows = (applicationData ?? []) as unknown as Array<{
        id: string;
        stage: Stage;
        rejection_reason: string | null;
        created_at: string;
        stage_changed_at: string;
        cv_path: string | null;
        job: { title: string; company: { name: string } | null };
      }>;
      const applicationIds = applicationRows.map((application) => application.id);
      const { data: eventRows, error: eventsError } = applicationIds.length
        ? await supabase
            .from("application_events")
            .select("application_id,event_type,from_stage,to_stage,detail,created_at,actor_role")
            .in("application_id", applicationIds)
            .order("created_at", { ascending: true })
        : { data: [], error: null };
      if (eventsError) throw eventsError;

      const eventsByApplication = new Map<string, CandidateExportInput["applications"][number]["events"]>();
      for (const event of eventRows ?? []) {
        const events = eventsByApplication.get(event.application_id) ?? [];
        events.push({
          event_type: event.event_type,
          from_stage: event.from_stage,
          to_stage: event.to_stage,
          detail: event.detail,
          created_at: event.created_at,
          actor_role: event.actor_role,
        });
        eventsByApplication.set(event.application_id, events);
      }

      const exportInput: CandidateExportInput = {
        candidate,
        applications: applicationRows.map((application) => ({
          id: application.id,
          job_title: application.job.title,
          company_name: application.job.company?.name ?? "Unknown company",
          stage: application.stage,
          rejection_reason: application.rejection_reason,
          created_at: application.created_at,
          stage_changed_at: application.stage_changed_at,
          cv_path: application.cv_path,
          events: eventsByApplication.get(application.id) ?? [],
        })),
      };
      const exportedAt = new Date();
      let candidateExport = buildCandidateExport(exportInput, exportedAt);
      const zipFiles: Record<string, Uint8Array> = {
        "data.json": strToU8(JSON.stringify(candidateExport.data, null, 2)),
      };
      const unavailableCvIds = new Set<string>();
      const cvDownloads = await Promise.all(candidateExport.cvFiles.map(async (cvFile) => {
        try {
          const { data, error } = await supabase.storage.from("cvs").download(cvFile.path);
          if (error || !data) throw error ?? new Error("CV file not found");
          return { ...cvFile, bytes: new Uint8Array(await data.arrayBuffer()) };
        } catch {
          unavailableCvIds.add(cvFile.application_id);
          return null;
        }
      }));
      for (const cvDownload of cvDownloads) {
        if (cvDownload) zipFiles[`cvs/${cvDownload.filename}`] = cvDownload.bytes;
      }
      candidateExport = buildCandidateExport(exportInput, exportedAt, unavailableCvIds);
      zipFiles["summary.txt"] = strToU8(candidateExport.summary);

      const archive = zipSync(zipFiles, { level: 6 });
      const downloadUrl = URL.createObjectURL(new Blob([new Uint8Array(archive)], { type: "application/zip" }));
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `candidate-export-${safeCandidateExportName(candidate.name)}-${exportedAt.toISOString().slice(0, 10)}.zip`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      toast.success("Candidate data exported");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export candidate data.");
    } finally {
      setExporting(false);
    }
  }
  const deleting = removeCandidate.isPending || removeApplication.isPending;

  return <><Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="w-full overflow-y-auto sm:max-w-lg"><SheetHeader><SheetTitle>{app?.candidate.name ?? "Candidate"}</SheetTitle><SheetDescription>Candidate details and application</SheetDescription></SheetHeader>{app && <div className="space-y-6 p-4">
    <section className="space-y-2"><h3 className="text-sm font-semibold">Contact</h3><a className="block text-sm text-primary underline" href={`mailto:${app.candidate.email}`}>{app.candidate.email}</a>{app.candidate.phone && <a className="block text-sm text-primary underline" href={candidatePhoneHref(app.candidate.phone)}>{app.candidate.phone}</a>}<div className="flex gap-3 text-sm">{app.candidate.linkedin_url && <a href={app.candidate.linkedin_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">LinkedIn</a>}{app.candidate.github_url && <a href={app.candidate.github_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">GitHub</a>}</div><Button variant="outline" size="sm" aria-pressed={editing} className={editing ? "bg-accent text-accent-foreground" : ""} onClick={() => setEditing(!editing)}>Edit</Button></section>
    {editing && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); save.mutate({ name: String(f.get("name")), email: String(f.get("email")), phone: String(f.get("phone")), linkedin_url: String(f.get("linkedin_url")), github_url: String(f.get("github_url")), notes: String(f.get("notes")) }); }}><Label>Name<Input name="name" defaultValue={app.candidate.name} required /></Label><Label>Email<Input name="email" type="email" defaultValue={app.candidate.email} required /></Label><Label>Phone<Input name="phone" type="tel" defaultValue={app.candidate.phone ?? ""} /></Label><Label>LinkedIn URL<Input name="linkedin_url" defaultValue={app.candidate.linkedin_url ?? ""} /></Label><Label>GitHub URL<Input name="github_url" defaultValue={app.candidate.github_url ?? ""} /></Label><Label>Notes<Textarea name="notes" defaultValue={app.candidate.notes ?? ""} rows={3} /></Label><Button className="mt-2" disabled={save.isPending}>Save changes</Button></form>}
    <section className="space-y-2"><h3 className="text-sm font-semibold">Application</h3><p className="text-sm">{app.job.title}</p><p className="text-xs text-muted-foreground">Applied {new Date(app.created_at).toLocaleDateString()}</p><div className="flex items-center gap-2"><Select value={app.stage} disabled={isMoving} onValueChange={(v) => move(app.id, v as Stage)}><SelectTrigger aria-label="Move candidate to stage"><SelectValue /></SelectTrigger><SelectContent>{STAGES.map((s) => <SelectItem key={s} value={s}>{STAGE_LABELS[s]}</SelectItem>)}</SelectContent></Select>{isMoving && <span role="status" className="text-xs text-muted-foreground">Saving…</span>}</div><Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete("job")}><Trash2 className="size-4" />Remove from this job</Button></section>
    <section className="space-y-2"><h3 className="text-sm font-semibold">CV</h3><div className="flex items-center gap-2">{app.cv_path && <Button variant="outline" size="sm" onClick={async () => { try { window.open(await getCvUrl(app.cv_path!), "_blank", "noopener,noreferrer"); } catch { toast.error("Could not open the CV."); } }}>Download CV</Button>}<input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const selected = e.target.files?.[0]; e.target.value = ""; if (selected) upload.mutate(selected); }} /><Button variant="outline" size="sm" disabled={upload.isPending} onClick={() => fileInput.current?.click()}><Upload className="size-4" />{upload.isPending ? "Uploading…" : app.cv_path ? "Replace CV" : "Upload CV"}</Button></div></section>
    {app.stage === "rejected" && app.rejection_reason && <section className="border-t pt-4"><h3 className="text-sm font-semibold">Rejection reason</h3><p className="text-sm text-muted-foreground">{app.rejection_reason}</p></section>}
    <section className="border-t pt-4"><h3 className="text-sm font-semibold">Notes</h3><p className="text-sm text-muted-foreground">{app.candidate.notes || "No notes yet."}</p></section><section className="border-t pt-4"><h3 className="text-sm font-semibold">Activity</h3>{eventsLoading ? <p className="text-sm text-muted-foreground">Loading activity…</p> : eventsError ? <p className="text-sm text-muted-foreground">Could not load activity.</p> : events.length ? <ol className="space-y-3">{events.map((event) => <li key={event.id} className="border-l-2 pl-3"><p className="text-sm">{eventDescription(event)}</p><p className="text-xs text-muted-foreground">{eventActor(event)} · <time title={new Date(event.created_at).toLocaleString()}>{relativeTime(event.created_at)}</time></p>{(event.to_stage === "rejected" || event.event_type.toLowerCase().includes("reject")) && event.detail && <p className="mt-1 text-xs text-muted-foreground">Reason: {event.detail}</p>}</li>)}</ol> : <p className="text-sm text-muted-foreground">No activity yet.</p>}</section><section className="border-t pt-4"><h3 className="text-sm font-semibold">AI assessment</h3><p className="text-sm text-muted-foreground">Assessment coming later.</p></section>
    <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-4"><h3 className="font-semibold text-destructive">Danger zone</h3><p className="mt-1 text-sm text-muted-foreground">Permanently remove this candidate and every application, note, event, and CV file across all jobs.</p><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={exporting} onClick={() => void exportCandidateData()}>{exporting ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}{exporting ? "Exporting…" : "Export data"}</Button><Button variant="destructive" size="sm" onClick={() => setConfirmDelete("all")}><Trash2 className="size-4" />Delete candidate from all jobs</Button></div></section>
  </div>}</SheetContent></Sheet>
  <Dialog open={confirmDelete !== null} onOpenChange={(isOpen) => { if (!isOpen && !deleting) setConfirmDelete(null); }}><DialogContent><DialogHeader><DialogTitle>{confirmDelete === "all" ? `Delete ${app?.candidate.name ?? "candidate"} from all jobs?` : `Remove ${app?.candidate.name ?? "candidate"} from ${app?.job.title ?? "this job"}?`}</DialogTitle></DialogHeader><div className="space-y-2 text-sm text-muted-foreground">{confirmDelete === "all" ? <><p>This permanently deletes the candidate, their notes, and all related data across {candidateApplications.length} {candidateApplications.length === 1 ? "application" : "applications"}, including {cvCount} attached {cvCount === 1 ? "CV file" : "CV files"}.</p><p>Affected jobs: {jobTitles.length ? jobTitles.join(", ") : "None"}.</p></> : lastApplication ? <p>This is their only application, so the candidate will be deleted too, including their notes and all related data.</p> : <p>This permanently removes this application and its CV file. The candidate and their other applications will remain.</p>}<p>This action cannot be undone.</p></div><DialogFooter><Button type="button" variant="outline" disabled={deleting} onClick={() => setConfirmDelete(null)}>Cancel</Button><Button type="button" variant="destructive" disabled={deleting} onClick={confirmDeletion}>{deleting ? "Deleting…" : confirmDelete === "all" ? "Delete from all jobs" : "Remove from this job"}</Button></DialogFooter></DialogContent></Dialog></>;
}
