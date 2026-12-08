import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function RequiredLabel({
  htmlFor,
  id,
  children,
  className,
}: {
  htmlFor?: string;
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Label
      htmlFor={htmlFor}
      id={id}
      className={cn("after:ml-0.5 after:text-destructive after:content-['*']", className)}
    >
      {children}
    </Label>
  );
}
