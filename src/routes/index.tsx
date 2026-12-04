import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { homeForRole, useAuth } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Hirebase — Applicant tracking" }] }),
  component: Index,
});

function Index() {
  const { session, profile, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    navigate({ to: session ? homeForRole(profile?.role) : "/login", replace: true });
  }, [loading, session, profile, navigate]);
  return <div className="min-h-screen bg-background" />;
}
