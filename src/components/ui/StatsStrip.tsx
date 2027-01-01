import { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface StatItem {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  valueClassName?: string;
}

interface StatsStripProps {
  items: StatItem[];
  columns?: 3 | 4;
}

/**
 * Single unified hairline-divided KPI strip replacing fragmented 3-4 card grids.
 * Keeps vertical rhythm tight and avoids "boxes stacked on boxes".
 */
export function StatsStrip({ items, columns }: StatsStripProps) {
  const cols = columns ?? (items.length === 3 ? 3 : 4);
  const gridClass =
    cols === 3
      ? "grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x"
      : "grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x";

  return (
    <dl
      className={cn(
        "atelier-sheet grid overflow-hidden rounded-2xl border border-border/90 bg-surface divide-border/75",
        gridClass
      )}
    >
      {items.map((item, idx) => (
        <div key={idx} className="min-w-0 px-5 py-4">
          <dt className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-muted">
            <span className="truncate">{item.label}</span>
            {item.icon ? <span className="shrink-0 opacity-80">{item.icon}</span> : null}
          </dt>
          <dd
            className={cn(
              "mt-1.5 truncate text-[22px] font-semibold tracking-tight tabular-nums text-foreground",
              item.valueClassName
            )}
          >
            {item.value}
          </dd>
          {item.sub ? (
            <p className="mt-1 truncate text-[11.5px] text-muted tabular-nums">
              {item.sub}
            </p>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
