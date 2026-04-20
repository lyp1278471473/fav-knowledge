import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
  {
    variants: {
      variant: {
        neutral: "bg-white text-[var(--muted-foreground)] ring-1 ring-[var(--line)]",
        success: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100",
        warning: "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
        danger: "bg-rose-50 text-rose-700 ring-1 ring-rose-100",
        info: "bg-[var(--primary-soft)] text-[var(--primary)] ring-1 ring-[var(--primary-soft)]"
      }
    },
    defaultVariants: {
      variant: "neutral"
    }
  }
);

export function Badge({
  className,
  variant,
  children
}: HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>) {
  return <div className={cn(badgeVariants({ variant }), className)}>{children}</div>;
}
