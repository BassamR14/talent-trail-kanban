import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/ats/AppShell";

export const Route = createFileRoute("/admin")({
  ssr: false,
  component: AdminLayout,
});

function AdminLayout() {
  const { session, profile, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (!session) navigate({ to: "/login", replace: true });
    else if (profile?.role !== "admin") navigate({ to: "/jobs", replace: true });
  }, [loading, session, profile, navigate]);
  if (loading || profile?.role !== "admin") return <div className="min-h-screen bg-muted/40" />;
  return <AppShell><Outlet /></AppShell>;
}
