import { ReactNode } from "react";

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  backAction?: ReactNode;
  actions?: ReactNode;
}

/**
 * Single shared page header layout across all views in emxinh.house.
 * Guarantees the title block shrinks cleanly (`min-w-0 flex-1`) so primary/secondary
 * action buttons stay pinned to the top-right corner and never wrap onto the left edge.
 */
export function PageHeader({
  title,
  subtitle,
  backAction,
  actions,
}: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        {backAction && <div className="mb-1.5">{backAction}</div>}
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
