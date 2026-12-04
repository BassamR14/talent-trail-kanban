import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/ats/AppShell";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({ meta: [{ title: "Admin — Hirebase" }] }),
  component: AdminPage,
});

function AdminPage() {
  const { session, profile, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (!session) navigate({ to: "/login", replace: true });
    else if (profile?.role !== "admin") navigate({ to: "/jobs", replace: true });
  }, [loading, session, profile, navigate]);
  if (loading || profile?.role !== "admin") return <div className="min-h-screen bg-muted/40" />;
  return (
    <AppShell nav={false}>
      <h1 className="text-xl font-semibold">Admin</h1>
      <p className="mt-1 text-sm text-muted-foreground">The admin area is coming soon.</p>
    </AppShell>
  );
}
