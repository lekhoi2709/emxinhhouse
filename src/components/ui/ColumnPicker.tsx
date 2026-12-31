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
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4a4540] transition hover:bg-[#f5f2ee] dark:border-[#35312c] dark:bg-[#1a1917] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
      >
        <Columns3 className="h-3.5 w-3.5" strokeWidth={1.75} />
        {buttonLabel}
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-xl border border-[#e0d9d0] bg-white p-2 shadow-lg dark:border-[#322e2a] dark:bg-[#1d1b18]">
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {columns.map((col) => {
              const checked = isColumnVisible(tableId, col.key);
              return (
                <label
                  key={col.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[#1f1d1b] hover:bg-[#f5f2ee] dark:text-[#f5f2ee] dark:hover:bg-[#282521]"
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
