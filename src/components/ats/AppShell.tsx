import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AppHeader } from "@/components/ats/AppHeader";

export function AppShell({ children, nav = true, wide = false }: { children: ReactNode; nav?: boolean; wide?: boolean }) {
  const maxWidth = wide ? "max-w-[1680px]" : "max-w-[1400px]";
  return (
    <div className="min-h-screen bg-muted/40">
      <AppHeader nav={nav} />
      <main className={cn("mx-auto px-4 py-6", maxWidth)}>{children}</main>
    </div>
  );
}
