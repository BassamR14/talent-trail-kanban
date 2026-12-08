import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight, BriefcaseBusiness, Users, UserPlus, Activity } from "lucide-react";
import {
  applicationsQuery,
  computeOverviewStats,
  eventActor,
  eventDescription,
  getStaleApplications,
  jobsQuery,
  platformSummaryQuery,
  recentApplicationEventsQuery,
  relativeTime,
  STAGES,
  STAGE_LABELS,
} from "@/lib/ats";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { companyIdForRole } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryState } from "@/components/ats/QueryState";

export const Route = createFileRoute("/_app/overview")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Overview — Hirebase" },
      { name: "description", content: "A snapshot of your hiring activity." },
    ],
  }),
  component: OverviewPage,
});

function OverviewPage() {
  const { profile } = useAuth();
  const { selectedCompanyId } = useAdminCompany();
  const companyId = companyIdForRole(profile?.role ?? "customer", selectedCompanyId);
  const platformMode = profile?.role === "admin" && !selectedCompanyId;
  const platform = useQuery({ ...platformSummaryQuery, enabled: platformMode });
  const jobsQueryOptions = jobsQuery(companyId);
  const applicationsQueryOptions = applicationsQuery(companyId);
  const jobsResult = useQuery({ ...jobsQueryOptions, enabled: !platformMode });
  const applicationsResult = useQuery({ ...applicationsQueryOptions, enabled: !platformMode });
  const activity = useQuery({ ...recentApplicationEventsQuery(companyId), enabled: !platformMode });
  const [showAllStale, setShowAllStale] = useState(false);

  if (platformMode)
    return <PlatformOverview summary={platform.data} loading={platform.isLoading} error={platform.error} retry={() => void platform.refetch()} />;
  const jobs = jobsResult.data ?? [];
  const apps = applicationsResult.data ?? [];
  const loading = jobsResult.isLoading || applicationsResult.isLoading;
  const stats = computeOverviewStats(apps, jobs);
  const stale = getStaleApplications(apps);
  const openJobs = jobs.filter((job) => job.status === "open");

  return (
    <QueryState
      label="hiring overview"
      loading={loading}
      error={jobsResult.error ?? applicationsResult.error}
      onRetry={() => { void jobsResult.refetch(); void applicationsResult.refetch(); }}
      loadingState={<OverviewSkeleton />}
    >
    {jobs.length === 0 ? (
      <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center">
        <BriefcaseBusiness className="mx-auto mb-3 size-8 text-primary" />
        <h1 className="text-xl font-semibold">Your hiring starts here</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Create a job to begin building your pipeline and invite candidates to apply.
        </p>
        <Button asChild className="mt-5">
          <Link to="/jobs">Create your first job</Link>
        </Button>
      </div>
    ) : (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="text-sm text-muted-foreground">A snapshot of your hiring activity.</p>
      </div>
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Hiring summary">
        <SummaryCard
          icon={<BriefcaseBusiness className="size-4" />}
          label="Open jobs"
          value={stats.openJobs}
        />
        <SummaryCard
          icon={<Users className="size-4" />}
          label="Active candidates"
          value={stats.activeCandidates}
        />
        <SummaryCard
          icon={<UserPlus className="size-4" />}
          label="New this week"
          value={stats.newThisWeek}
        />
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Pipeline stages">
          <div className="space-y-3">
            {STAGES.map((stage) => {
              const max = Math.max(1, ...STAGES.map((item) => stats.countPerStage[item]));
              return (
                <div
                  key={stage}
                  className="grid grid-cols-[90px_1fr_2rem] items-center gap-3 text-sm"
                >
                  <span className="text-muted-foreground">{STAGE_LABELS[stage]}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${(stats.countPerStage[stage] / max) * 100}%` }}
                    />
                  </div>
                  <span className="text-right tabular-nums">{stats.countPerStage[stage]}</span>
                </div>
              );
            })}
            {apps.length === 0 && (
              <p className="text-sm text-muted-foreground">No candidates in your pipeline yet.</p>
            )}
          </div>
        </Panel>
        <Panel
          title="Needs attention"
          action={
            stale.length > 5 ? (
              <Button variant="ghost" size="sm" onClick={() => setShowAllStale(!showAllStale)}>
                {showAllStale ? "Show less" : `Show all (${stale.length})`}
              </Button>
            ) : undefined
          }
        >
          {stale.length ? (
            <ul className="divide-y">
              {(showAllStale ? stale : stale.slice(0, 5)).map((app) => (
                <li key={app.id} className="py-2.5">
                  <Link
                    to="/board"
                    search={{ job: "", q: "", application: app.id }}
                    className="flex items-center justify-between gap-3 rounded-sm hover:text-primary"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {app.candidate.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {app.job.title} · {STAGE_LABELS[app.stage]}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {daysInStage(app.stage_changed_at)}d
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing has been waiting more than 14 days.
            </p>
          )}
        </Panel>
        <Panel title="Recent activity">
          <QueryState
            label="recent activity"
            loading={activity.isLoading}
            error={activity.error}
            onRetry={() => void activity.refetch()}
            empty={activity.data?.length === 0}
            emptyState={<p className="text-sm text-muted-foreground">No recent activity yet.</p>}
            loadingState={(
              <div className="space-y-3">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            )}
          >
              <ol className="space-y-3">
                {(activity.data ?? []).map((event) => (
                  <li key={event.id} className="border-l-2 pl-3">
                    <p className="text-sm">
                      {eventDescription(event)} ·{" "}
                      <span className="font-medium">
                        {event.application?.candidate?.name ?? "Candidate"}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {event.application?.job?.title ?? "Job"} · {eventActor(event)} ·{" "}
                      <time title={new Date(event.created_at).toLocaleString()}>
                        {relativeTime(event.created_at)}
                      </time>
                    </p>
                  </li>
                ))}
              </ol>
          </QueryState>
        </Panel>
        <Panel
          title="Open jobs"
          action={
            <Link
              to="/jobs"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              All jobs <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          {openJobs.length ? (
            <ul className="divide-y">
              {openJobs.map((job) => (
                <li key={job.id} className="py-2.5">
                  <Link
                    to="/board"
                    search={{ job: job.id, q: "" }}
                    className="flex items-center justify-between gap-3 hover:text-primary"
                  >
                    <span className="truncate text-sm font-medium">{job.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {stats.activeCandidatesPerJob[job.id] ?? 0} active
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">There are no open jobs right now.</p>
          )}
        </Panel>
      </section>
    </div>
    )}
    </QueryState>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {icon}
        {label}
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function PlatformOverview({
  summary,
  loading,
  error,
  retry,
}: {
  summary: { companies: number; users: number; openJobs: number; candidates: number } | undefined;
  loading: boolean;
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Platform overview</h1>
        <p className="text-sm text-muted-foreground">
          Choose a company in the header to view its hiring overview.
        </p>
      </div>
      <QueryState label="platform summary" loading={loading} error={error} onRetry={retry} loadingState={<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-24" />)}</div>}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Companies", summary?.companies],
          ["Users", summary?.users],
          ["Open jobs", summary?.openJobs],
          ["Candidates", summary?.candidates],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{value ?? 0}</p>
          </div>
        ))}
      </div>
      </QueryState>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-10 w-48" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-24" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-56" />
        ))}
      </div>
    </div>
  );
}

function daysInStage(changedAt: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(changedAt).getTime()) / 86_400_000));
}
