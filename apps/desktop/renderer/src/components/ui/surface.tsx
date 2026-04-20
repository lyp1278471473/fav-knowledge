import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Surface({
  className,
  children
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("soft-panel rounded-2xl", className)}>{children}</div>;
}
