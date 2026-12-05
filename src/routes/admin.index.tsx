import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/")({
  ssr: false,
  component: AdminIndex,
});

function AdminIndex() {
  return <Navigate to="/admin/companies" replace />;
}
