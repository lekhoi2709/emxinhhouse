import { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/cn";

interface AlertBannerProps {
  tone: "success" | "error" | "warning";
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<AlertBannerProps["tone"], string> = {
  success:
    "border-emerald-200/80 bg-emerald-50/75 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-300",
  error:
    "border-rose-200/80 bg-rose-50/75 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-300",
  warning:
    "border-amber-200/80 bg-amber-50/75 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300",
};

export function AlertBanner({ tone, children, className }: AlertBannerProps) {
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "warning"
        ? AlertTriangle
        : AlertCircle;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs",
        TONE_CLASSES[tone],
        className
      )}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}
