import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { homeForRole, useAuth } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Hirebase — Applicant tracking" },
    { name: "description", content: "Multi-tenant hiring pipelines for recruiters and customer teams." },
    { property: "og:title", content: "Hirebase — Applicant tracking" },
    { property: "og:description", content: "Multi-tenant hiring pipelines for recruiters and customer teams." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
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
