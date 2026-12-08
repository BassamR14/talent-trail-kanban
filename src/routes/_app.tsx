import { createFileRoute, Outlet, useMatch, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { AppShell } from "@/components/ats/AppShell";
import { LoaderCircle } from "lucide-react";

export const Route = createFileRoute("/_app")({
  ssr: false,
  component: CustomerLayout,
});

function CustomerLayout() {
  const { session, profile, loading } = useAuth();
  const { selectedCompany, selectionReady, companiesLoading } = useAdminCompany();
  const navigate = useNavigate();
  const isBoard = Boolean(useMatch({ from: "/_app/board", shouldThrow: false }));
  const isOverview = Boolean(useMatch({ from: "/_app/overview", shouldThrow: false }));
  const isAdmin = profile?.role === "admin";
  const adminLoading = isAdmin && (!selectionReady || companiesLoading);

  useEffect(() => {
    if (loading || adminLoading) return;
    if (!session) navigate({ to: "/login", replace: true });
    else if (isAdmin && !selectedCompany && !isOverview) navigate({ to: "/admin/companies", replace: true });
  }, [loading, adminLoading, session, isAdmin, selectedCompany, isOverview, navigate]);

  if (loading || adminLoading) return <div className="flex min-h-screen items-center justify-center bg-muted/40" role="status" aria-label="Loading workspace"><LoaderCircle className="size-6 animate-spin text-muted-foreground" /></div>;
  if (!session || (isAdmin && !selectedCompany && !isOverview)) return <div className="min-h-screen bg-muted/40" />;
  if (!isAdmin && profile?.role !== "customer") return <div className="flex min-h-screen items-center justify-center bg-muted/40" role="status" aria-label="Loading workspace"><LoaderCircle className="size-6 animate-spin text-muted-foreground" /></div>;
  if (!isAdmin && !profile.company_id)
    return (
      <AppShell nav={false}>
        <p className="text-sm text-muted-foreground">Your account isn't linked to a company yet. Ask your administrator to assign one.</p>
      </AppShell>
    );
  return <AppShell wide={isBoard}><Outlet /></AppShell>;
}
