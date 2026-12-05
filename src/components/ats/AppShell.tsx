import type { ReactNode } from "react";
import { Building2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useAdminCompany } from "@/lib/admin-company";
import { AppHeader } from "@/components/ats/AppHeader";
import { Button } from "@/components/ui/button";

export function AppShell({ children, nav = true, wide = false }: { children: ReactNode; nav?: boolean; wide?: boolean }) {
  const { profile } = useAuth();
  const { selectedCompany, clearCompany } = useAdminCompany();
  const maxWidth = wide ? "max-w-[1680px]" : "max-w-[1400px]";
  return (
    <div className="min-h-screen bg-muted/40">
      <AppHeader nav={nav} />
      {profile?.role === "admin" && selectedCompany && (
        <div className="border-b border-primary/20 bg-accent">
          <div className={cn("mx-auto flex items-center gap-2 px-4 py-2 text-sm", maxWidth)}>
            <Building2 className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate">Viewing as <strong>{selectedCompany.name}</strong> — changes affect this customer</span>
            <Button variant="ghost" size="sm" className="h-7 shrink-0" onClick={clearCompany}><X className="size-3.5" /> Exit</Button>
          </div>
        </div>
      )}
      <main className={cn("mx-auto px-4 py-6", maxWidth)}>{children}</main>
    </div>
  );
}
