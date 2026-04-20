import { cn } from "@/lib/utils";

export function BrandMark({
  className,
  insetClassName
}: {
  className?: string;
  insetClassName?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[28%] bg-[linear-gradient(145deg,#5b78f6_0%,#3b5bdb_45%,#2746b6_100%)]",
        className
      )}
    >
      <div className="absolute inset-[8%] rounded-[24%] bg-[radial-gradient(circle_at_22%_18%,rgba(255,255,255,0.3),transparent_42%)]" />
      <svg
        viewBox="0 0 120 120"
        aria-hidden="true"
        className={cn("absolute inset-[12%] h-auto w-[76%]", insetClassName)}
      >
        <defs>
          <linearGradient id="brand-card-back" x1="30" y1="25" x2="64" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#dfe7ff" />
            <stop offset="1" stopColor="#c8d5ff" />
          </linearGradient>
          <linearGradient id="brand-card-front" x1="52" y1="18" x2="85" y2="74" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fffefd" />
            <stop offset="1" stopColor="#f1f5ff" />
          </linearGradient>
          <linearGradient id="brand-tray" x1="24" y1="68" x2="96" y2="98" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#3149b9" />
            <stop offset="1" stopColor="#20357f" />
          </linearGradient>
        </defs>

        <g opacity="0.18">
          <rect x="26" y="82" width="68" height="14" rx="5" fill="#08153f" />
        </g>

        <g transform="rotate(-7 47 52)">
          <rect x="31" y="22" width="38" height="54" rx="8" fill="#142b73" opacity="0.16" />
          <rect x="29" y="20" width="38" height="54" rx="8" fill="url(#brand-card-back)" />
          <rect x="35" y="31" width="20" height="4.5" rx="2.25" fill="#8da5f7" />
          <rect x="35" y="39" width="17" height="3.5" rx="1.75" fill="#aabbfb" />
        </g>

        <g>
          <rect x="45" y="17" width="39" height="57" rx="8.5" fill="#11286d" opacity="0.16" />
          <rect x="43" y="15" width="39" height="57" rx="8.5" fill="url(#brand-card-front)" />
          <path d="M67 13H75C77.7614 13 80 15.2386 80 18V32.5L71 26.8L62 32.5V18C62 15.2386 64.2386 13 67 13Z" fill="#f4b648" />
          <rect x="51" y="29" width="22" height="5.5" rx="2.75" fill="#3b5bdb" />
          <rect x="51" y="39" width="25" height="4" rx="2" fill="#9db0f8" />
          <rect x="51" y="47" width="18" height="4" rx="2" fill="#c3d1ff" />
        </g>

        <g>
          <path d="M22 71C22 65.4772 26.4772 61 32 61H88C93.5228 61 98 65.4772 98 71V88C98 93.5228 93.5228 98 88 98H32C26.4772 98 22 93.5228 22 88V71Z" fill="url(#brand-tray)" />
          <path d="M22 73.5C22 67.9772 26.4772 63.5 32 63.5H88C93.5228 63.5 98 67.9772 98 73.5V78H22V73.5Z" fill="#4761da" />
          <rect x="36" y="68.5" width="46" height="5" rx="2.5" fill="#6e89f6" opacity="0.92" />
        </g>
      </svg>
    </div>
  );
}
