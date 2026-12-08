import { useEffect, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type QueryStateProps = {
  label: string;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  empty?: boolean;
  emptyState?: ReactNode;
  loadingState?: ReactNode;
  children: ReactNode;
};

export function QueryState({
  label,
  loading,
  error,
  onRetry,
  empty = false,
  emptyState,
  loadingState,
  children,
}: QueryStateProps) {
  useEffect(() => {
    if (error) console.error(`Couldn't load ${label}`, error);
  }, [error, label]);

  if (loading) {
    return loadingState ?? (
      <div className="space-y-3" aria-label={`Loading ${label}`}>
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4" role="alert">
        <p className="text-sm text-destructive">Couldn&apos;t load {label}.</p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <LoaderCircle className="size-4" /> Retry
        </Button>
      </div>
    );
  }

  if (empty && emptyState !== undefined) return <>{emptyState}</>;
  return <>{children}</>;
}
