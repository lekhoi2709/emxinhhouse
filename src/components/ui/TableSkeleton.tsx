import { ReactNode } from "react";

interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

export function TableSkeleton({ rows = 5, columns = 5 }: TableSkeletonProps) {
  return (
    <div className="atelier-sheet overflow-hidden rounded-2xl border border-border/90 bg-surface">
      <div className="border-b border-border bg-surface px-5 py-3.5">
        <div className="h-3 w-40 animate-pulse rounded-full bg-surface-subtle" />
      </div>
      <div className="divide-y divide-border/80">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex items-center gap-4 px-5 py-3.5">
            {Array.from({ length: columns }).map((__, c) => (
              <div
                key={c}
                className={`h-3 animate-pulse rounded-full bg-surface-subtle ${
                  c === 0 ? "flex-[2]" : "flex-1"
                }`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="atelier-sheet flex flex-col items-center justify-center rounded-2xl border border-border/90 bg-surface px-6 py-14 text-center">
      {icon && (
        <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-surface-subtle text-muted">
          {icon}
        </div>
      )}
      <p className="font-display text-[16px] font-medium text-foreground">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
