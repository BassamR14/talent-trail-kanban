import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Briefcase, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const linkCls = "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground";

export function AppHeader({ nav = true }: { nav?: boolean }) {
  const { profile } = useAuth();
  const { companies, companiesLoading, selectedCompanyId, selectCompany } = useAdminCompany();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAdmin = profile?.role === "admin";
  const hasCompany = Boolean(selectedCompanyId);

  function scopedLinkProps() {
    return {
      "aria-disabled": !hasCompany,
      tabIndex: hasCompany ? undefined : -1,
      className: cn(linkCls, !hasCompany && "pointer-events-none opacity-40"),
    };
  }

  return (
    <header className="sticky top-0 z-20 border-b bg-background">
      <div className="mx-auto flex h-14 max-w-[1680px] items-center gap-4 px-4">
        <Link to="/overview" className="flex shrink-0 items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Briefcase className="size-3.5" />
          </div>
          <span className="font-semibold tracking-tight">Hirebase</span>
        </Link>
        {nav && (
          <nav className="flex min-w-0 items-center gap-1 overflow-x-auto" aria-label="Main navigation">
            <Link to="/overview" className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Overview</Link>
            {isAdmin && (
              <>
                <Link to="/admin/companies" className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Companies</Link>
                <Link to="/admin/users" className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Users</Link>
                <div className="mx-2 flex shrink-0 items-center gap-2">
                  <span className="whitespace-nowrap text-xs text-muted-foreground">Viewing:</span>
                  <Select value={selectedCompanyId ?? ""} onValueChange={selectCompany} disabled={companiesLoading || companies.length === 0}>
                    <SelectTrigger aria-label="Viewing company" className="h-8 w-44">
                      <SelectValue placeholder="Select company" />
                    </SelectTrigger>
                    <SelectContent>
                      {companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            {isAdmin ? (
              <>
                <Link to="/jobs" {...scopedLinkProps()} activeProps={{ className: "bg-muted text-foreground" }}>Jobs</Link>
                <Link to="/board" search={{ job: "", q: "" }} {...scopedLinkProps()} activeProps={{ className: "bg-muted text-foreground" }}>Pipeline</Link>
              </>
            ) : (
              <>
                <Link to="/jobs" className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Jobs</Link>
                <Link to="/board" search={{ job: "", q: "" }} className={linkCls} activeProps={{ className: "bg-muted text-foreground" }}>Pipeline</Link>
              </>
            )}
          </nav>
        )}
        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-3">
          <span className="hidden truncate text-sm text-muted-foreground sm:inline">{profile?.email}</span>
          <Button variant="ghost" size="sm" onClick={async () => { await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); navigate({ to: "/login", replace: true }); }}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}
