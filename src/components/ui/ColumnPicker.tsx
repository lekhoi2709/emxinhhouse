import { useEffect, useRef, useState } from "react";
import { Columns3 } from "lucide-react";
import { usePreferences } from "@/lib/preferences";

export interface ColumnDef {
  key: string;
  label: string;
}

interface ColumnPickerProps {
  tableId: string;
  columns: ColumnDef[];
  buttonLabel: string;
}

export function ColumnPicker({ tableId, columns, buttonLabel }: ColumnPickerProps) {
  const { isColumnVisible, toggleColumn } = usePreferences();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener("mousedown", onDocClick);
    return () => window.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-subtle transition hover:bg-surface-hover"
      >
        <Columns3 className="h-3.5 w-3.5" strokeWidth={1.75} />
        {buttonLabel}
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-xl border border-border bg-surface p-2 shadow-lg">
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {columns.map((col) => {
              const checked = isColumnVisible(tableId, col.key);
              return (
                <label
                  key={col.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-surface-hover"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(tableId, col.key)}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
