import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/brand/brand-mark";

export function BrandLockup({
  title,
  subtitle,
  align = "left",
  size = "default",
  className
}: {
  title?: string;
  subtitle?: string;
  align?: "left" | "center";
  size?: "compact" | "default" | "hero";
  className?: string;
}) {
  const isHero = size === "hero";
  const isCompact = size === "compact";

  return (
    <div
      className={cn(
        "flex items-center gap-4",
        align === "center" ? "flex-col text-center" : "text-left",
        className
      )}
    >
      <div className="relative">
        {isHero ? (
          <div className="absolute inset-[-14%] rounded-[32%] bg-[radial-gradient(circle,rgba(76,110,245,0.2),transparent_68%)] blur-xl" />
        ) : null}
        <BrandMark
          className={cn(
            "shrink-0 shadow-[0_16px_40px_rgba(39,70,182,0.18)]",
            isHero ? "h-24 w-24 rounded-[30%]" : isCompact ? "h-11 w-11 rounded-[24%]" : "h-14 w-14 rounded-[26%]"
          )}
        />
      </div>

      <div className={cn("space-y-1.5", align === "center" ? "max-w-md" : "")}>
        <div
          className={cn(
            "font-semibold tracking-tight text-[var(--foreground)]",
            isHero ? "text-4xl" : isCompact ? "text-sm" : "text-xl"
          )}
        >
          {title}
        </div>
        {subtitle ? (
          <p
            className={cn(
              "text-[var(--muted-foreground)]",
              isHero ? "text-base leading-7" : isCompact ? "text-xs leading-5" : "text-sm leading-6"
            )}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}
