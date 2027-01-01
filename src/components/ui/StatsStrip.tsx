import { ReactNode } from "react";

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
      className={`grid overflow-hidden rounded-xl border border-border bg-surface divide-border ${gridClass}`}
    >
      {items.map((item, idx) => (
        <div key={idx} className="min-w-0 px-4 py-3.5">
          <dt className="flex items-center justify-between gap-2 text-xs text-muted">
            <span className="truncate">{item.label}</span>
            {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
          </dt>
          <dd
            className={`mt-1 truncate text-xl font-semibold tracking-tight tabular-nums ${
              item.valueClassName ?? "text-foreground"
            }`}
          >
            {item.value}
          </dd>
          {item.sub ? (
            <p className="mt-0.5 truncate text-[11px] text-muted tabular-nums">
              {item.sub}
            </p>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
