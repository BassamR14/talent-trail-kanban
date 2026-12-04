import { createFileRoute, Outlet, useMatch, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/ats/AppShell";

export const Route = createFileRoute("/_app")({
  ssr: false,
  component: CustomerLayout,
});

function CustomerLayout() {
  const { session, profile, loading } = useAuth();
  const navigate = useNavigate();
  const isBoard = Boolean(useMatch({ from: "/_app/board", shouldThrow: false }));
  useEffect(() => {
    if (loading) return;
    if (!session) navigate({ to: "/login", replace: true });
    else if (profile?.role === "admin") navigate({ to: "/admin", replace: true });
  }, [loading, session, profile, navigate]);

  if (loading || !session || profile?.role !== "customer") return <div className="min-h-screen bg-muted/40" />;
  if (!profile.company_id)
    return (
      <AppShell nav={false}>
        <p className="text-sm text-muted-foreground">Your account isn't linked to a company yet. Ask your administrator to assign one.</p>
      </AppShell>
    );
  return (
    <AppShell wide={isBoard}>
      <Outlet />
    </AppShell>
  );
}
