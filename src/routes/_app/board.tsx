import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { z } from "zod";
import { useServerFn } from "@tanstack/react-start";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, FileText, Github, Linkedin, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { applicationsQuery, getCvUrl, filterApplications, invalidateRelatedQueries, jobsQuery, STAGES, STAGE_LABELS, type ApplicationRow, type Stage } from "@/lib/ats";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AddCandidateDialog } from "@/components/ats/AddCandidateDialog";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { companyIdForRole } from "@/lib/admin";
import { uploadApplicationCv } from "@/lib/apply.functions";
import { cvError } from "@/lib/apply";

const searchSchema = z.object({
  job: fallback(z.string(), "").default(""),
  q: fallback(z.string(), "").default(""),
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
  const { job, q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const { profile } = useAuth();
  const { selectedCompanyId } = useAdminCompany();
  const companyId = companyIdForRole(profile?.role ?? "customer", selectedCompanyId);
  const applicationOptions = applicationsQuery(companyId);
  const { data: jobs = [] } = useQuery(jobsQuery(companyId));
  const { data: apps = [], isLoading } = useQuery(applicationOptions);
  const [addOpen, setAddOpen] = useState(false);
  const [rejectedOpen, setRejectedOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const visible = useMemo(() => filterApplications(apps, job, q), [apps, job, q]);
  const activeApp = useMemo(() => (activeId ? apps.find((a) => a.id === activeId) ?? null : null), [apps, activeId]);
  const byStage = useMemo(() => {
    const m = Object.fromEntries(STAGES.map((s) => [s, [] as ApplicationRow[]])) as Record<Stage, ApplicationRow[]>;
    visible.forEach((a) => m[a.stage].push(a));
    return m;
  }, [visible]);

  const move = useMutation({
    mutationFn: async ({ id, stage }: { id: string; stage: Stage }) => {
      const { error } = await supabase.from("applications").update({ stage }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, stage }) => {
      await qc.cancelQueries({ queryKey: applicationOptions.queryKey });
      const prev = qc.getQueryData<ApplicationRow[]>(applicationOptions.queryKey);
      qc.setQueryData<ApplicationRow[]>(applicationOptions.queryKey, (old) => old?.map((a) => (a.id === id ? { ...a, stage } : a)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      qc.setQueryData(applicationOptions.queryKey, ctx?.prev);
      toast.error("Could not move the candidate.");
    },
    onSettled: () => invalidateRelatedQueries(qc, "applications"),
  });

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const stage = e.over?.id as Stage | undefined;
    const app = apps.find((a) => a.id === e.active.id);
    if (stage && app && app.stage !== stage) move.mutate({ id: app.id, stage });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold tracking-tight">Pipeline</h1>
        <Select value={job || "all"} onValueChange={(v) => navigate({ to: ".", search: (p) => ({ ...p, job: v === "all" ? "" : v }), replace: true })}>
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
        <Button onClick={() => setAddOpen(true)} disabled={jobs.length === 0}><Plus className="size-4" /> Add candidate</Button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <DndContext
          sensors={sensors}
          autoScroll={{ layoutShiftCompensation: false, canScroll: (el) => el.scrollHeight > el.clientHeight }}
          onDragStart={onDragStart}
          onDragCancel={() => setActiveId(null)}
          onDragEnd={onDragEnd}
        >
          <div className="flex gap-3 overflow-x-auto pb-2 lg:overflow-x-visible">
            {ACTIVE.map((s) => <Column key={s} stage={s} items={byStage[s]} />)}
            {rejectedOpen ? (
              <Column stage="rejected" items={byStage.rejected} onCollapse={() => setRejectedOpen(false)} />
            ) : (
              <CollapsedRejected count={byStage.rejected.length} onExpand={() => setRejectedOpen(true)} />
            )}
          </div>
          <DragOverlay dropAnimation={null}>{activeApp ? <CardBody app={activeApp} overlay /> : null}</DragOverlay>
        </DndContext>
      )}
      <AddCandidateDialog open={addOpen} onOpenChange={setAddOpen} jobs={jobs} defaultJobId={job || ""} companyId={companyId} />
    </div>
  );
}

function Column({ stage, items, onCollapse }: { stage: Stage; items: ApplicationRow[]; onCollapse?: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section ref={setNodeRef} data-testid={`column-${stage}`} className={cn("flex w-64 shrink-0 flex-col rounded-lg border bg-muted/60 transition-colors lg:w-auto lg:min-w-0 lg:flex-1", isOver && "border-primary bg-accent")}>
      <header className="flex items-center gap-2 px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{STAGE_LABELS[stage]}</h2>
        <span className="rounded-full bg-background px-1.5 text-xs font-medium text-muted-foreground">{items.length}</span>
        {onCollapse && (
          <Button variant="ghost" size="icon" className="ml-auto size-6" onClick={onCollapse} aria-label="Collapse Rejected"><ChevronRight className="size-4" /></Button>
        )}
      </header>
      <div className="flex min-h-32 flex-1 flex-col gap-2 px-2 pb-2">
        {items.map((a) => <Card key={a.id} app={a} />)}
      </div>
    </section>
  );
}

function CollapsedRejected({ count, onExpand }: { count: number; onExpand: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: "rejected" });
  return (
    <button ref={setNodeRef} onClick={onExpand} aria-label="Expand Rejected" className={cn("flex w-10 shrink-0 flex-col items-center gap-2 rounded-lg border bg-muted/60 py-2 text-muted-foreground hover:text-foreground", isOver && "border-destructive bg-destructive/10")}>
      <ChevronLeft className="size-4" />
      <span className="text-xs font-semibold uppercase tracking-wide [writing-mode:vertical-rl]">Rejected · {count}</span>
    </button>
  );
}

function Card({ app }: { app: ApplicationRow }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: app.id });
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={cn("cursor-grab rounded-md border bg-card p-2.5 text-sm shadow-xs active:cursor-grabbing", isDragging && "opacity-40")}
    >
      <CardDetails app={app} />
    </article>
  );
}

function CardBody({ app, overlay = false }: { app: ApplicationRow; overlay?: boolean }) {
  return (
    <article className={cn("rounded-md border bg-card p-2.5 text-sm shadow-xs", overlay && "cursor-grabbing shadow-lg")}>
      <CardDetails app={app} />
    </article>
  );
}

async function openCv(path: string) {
  const win = window.open("", "_blank");
  try {
    const url = await getCvUrl(path);
    if (win) win.location.href = url; else window.location.href = url;
  } catch {
    win?.close();
    toast.error("Could not open the CV.");
  }
}

function CardDetails({ app }: { app: ApplicationRow }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const uploadCv = useServerFn(uploadApplicationCv);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const fileError = cvError(file);
      if (fileError) throw new Error(fileError);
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

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{app.candidate.name}</p>
          <p className="truncate text-xs text-muted-foreground">{app.candidate.email}</p>
        </div>
        <div className="flex shrink-0 gap-1 text-muted-foreground">
          {app.cv_path && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => openCv(app.cv_path!)} aria-label="Download CV" title="Download CV" className="hover:text-foreground"><FileText className="size-3.5" /></button>}
          {app.candidate.linkedin_url && <a href={app.candidate.linkedin_url} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()} aria-label="LinkedIn" className="hover:text-foreground"><Linkedin className="size-3.5" /></a>}
          {app.candidate.github_url && <a href={app.candidate.github_url} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()} aria-label="GitHub" className="hover:text-foreground"><Github className="size-3.5" /></a>}
        </div>
      </div>
      <p className="mt-1.5 truncate text-xs text-primary">{app.job.title}</p>
      {app.candidate.notes && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{app.candidate.notes}</p>}
      <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); fileInput.current?.click(); }} disabled={upload.isPending} className="mt-1 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"><Upload className="size-3" />{upload.isPending ? "Uploading CV…" : app.cv_path ? "Replace CV" : "Upload CV"}</button>
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="Choose CV PDF" onChange={(e) => { const selected = e.target.files?.[0]; e.target.value = ""; if (selected) upload.mutate(selected); }} />
    </>
  );
}
