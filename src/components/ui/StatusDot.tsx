import { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type StatusDotTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "accent";

const DOT_CLASS: Record<StatusDotTone, string> = {
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
  info: "bg-sky-500",
  neutral: "bg-muted/55",
  accent: "bg-[var(--accent)]",
};

const TEXT_CLASS: Record<StatusDotTone, string> = {
  success: "text-emerald-800 dark:text-emerald-300",
  warning: "text-amber-800 dark:text-amber-300",
  danger: "text-rose-700 dark:text-rose-300",
  info: "text-sky-800 dark:text-sky-300",
  neutral: "text-muted",
  accent: "text-accent",
};

interface StatusDotProps {
  tone: StatusDotTone;
  children: ReactNode;
  className?: string;
}

/**
 * Quiet Parisian dot-and-label status indicator replacing noisy saturated badge boxes.
 */
export function StatusDot({ tone, children, className }: StatusDotProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium",
        TEXT_CLASS[tone],
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_CLASS[tone])}
      />
      <span>{children}</span>
    </span>
  );
}
