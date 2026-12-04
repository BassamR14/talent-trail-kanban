import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Briefcase, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function AppShell({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const linkCls = "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground";
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-6 px-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Briefcase className="size-3.5" />
            </div>
            <span className="font-semibold tracking-tight">Hirebase</span>
          </div>
          {nav && (
            <nav className="flex items-center gap-1">
              <Link to="/jobs" className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Jobs</Link>
              <Link to="/board" className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Pipeline</Link>
            </nav>
          )}
          <div className="ml-auto flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-sm text-muted-foreground sm:inline">{profile?.email}</span>
            <Button variant="ghost" size="sm" onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/login" }); }}>
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-6">{children}</main>
    </div>
  );
}
