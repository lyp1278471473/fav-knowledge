import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { AnalysisStatus } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateLabel(date: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(new Date(`${date}T00:00:00`));
}

export function formatDuration(minutes: number) {
  return `${minutes} 分钟`;
}

export function getStatusMeta(status: AnalysisStatus) {
  switch (status) {
    case "success":
      return { label: "已分析", variant: "success" as const };
    case "queued":
      return { label: "排队中", variant: "neutral" as const };
    case "processing":
      return { label: "分析中", variant: "warning" as const };
    case "failed":
      return { label: "失败", variant: "danger" as const };
    default:
      return { label: "未知", variant: "neutral" as const };
  }
}
