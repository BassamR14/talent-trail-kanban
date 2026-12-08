import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Briefcase, LogOut, Menu } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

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
      activeProps: { className: cn(linkCls, "bg-muted text-foreground", !hasCompany && "pointer-events-none opacity-40") },
    };
  }

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  const activeLinkCls = cn(linkCls, "bg-muted text-foreground");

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
          <nav className="hidden min-w-0 flex-1 items-center gap-1 lg:flex" aria-label="Main navigation">
            <Link to="/overview" className={linkCls} activeProps={{ className: activeLinkCls }}>Overview</Link>
            {isAdmin && (
              <>
                <Link to="/admin/companies" className={linkCls} activeProps={{ className: activeLinkCls }}>Companies</Link>
                <Link to="/admin/users" className={linkCls} activeProps={{ className: activeLinkCls }}>Users</Link>
                <div className="mx-2 flex shrink-0 items-center gap-2">
                  <span className="whitespace-nowrap text-xs text-muted-foreground">Viewing As:</span>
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
                <Link to="/jobs" {...scopedLinkProps()}>Jobs</Link>
                <Link to="/board" search={{ job: "", q: "" }} {...scopedLinkProps()}>Pipeline</Link>
              </>
            ) : (
              <>
                <Link to="/jobs" className={linkCls} activeProps={{ className: activeLinkCls }}>Jobs</Link>
                <Link to="/board" search={{ job: "", q: "" }} className={linkCls} activeProps={{ className: activeLinkCls }}>Pipeline</Link>
              </>
            )}
          </nav>
        )}
        <div className="ml-auto hidden min-w-0 shrink-0 items-center gap-3 lg:flex">
          <span className="hidden max-w-56 truncate text-sm text-muted-foreground lg:inline">{profile?.email}</span>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
        <div className="ml-auto lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open navigation menu"><Menu className="size-5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {profile?.email && <DropdownMenuLabel className="break-all font-normal text-muted-foreground">{profile.email}</DropdownMenuLabel>}
              {nav && (
                <>
                  {profile?.email && <DropdownMenuSeparator />}
                  <DropdownMenuItem asChild><Link to="/overview" className="w-full">Overview</Link></DropdownMenuItem>
                  {isAdmin && <>
                    <DropdownMenuItem asChild><Link to="/admin/companies" className="w-full">Companies</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link to="/admin/users" className="w-full">Users</Link></DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Viewing company</DropdownMenuLabel>
                    {companiesLoading ? <DropdownMenuItem disabled>Loading companies…</DropdownMenuItem> : companies.length ? (
                      <DropdownMenuRadioGroup value={selectedCompanyId ?? ""} onValueChange={selectCompany}>
                        {companies.map((company) => <DropdownMenuRadioItem key={company.id} value={company.id}>{company.name}</DropdownMenuRadioItem>)}
                      </DropdownMenuRadioGroup>
                    ) : <DropdownMenuItem disabled>No companies available</DropdownMenuItem>}
                  </>}
                  {isAdmin && !hasCompany ? <DropdownMenuItem disabled>Jobs (select a company first)</DropdownMenuItem> : <DropdownMenuItem asChild><Link to="/jobs" className="w-full">Jobs</Link></DropdownMenuItem>}
                  {isAdmin && !hasCompany ? <DropdownMenuItem disabled>Pipeline (select a company first)</DropdownMenuItem> : <DropdownMenuItem asChild><Link to="/board" search={{ job: "", q: "" }} className="w-full">Pipeline</Link></DropdownMenuItem>}
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onSelect={() => void signOut()}><LogOut className="size-4" /> Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
