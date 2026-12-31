import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Columns3,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { TableColumnSpec, TableLayoutController } from "@/lib/tableLayout";

interface TableLayoutPickerProps {
  layout: TableLayoutController;
  label?: string;
}

export function TableLayoutPicker({ layout, label }: TableLayoutPickerProps) {
  const { lang } = useI18n();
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

  const btnText = label ?? (lang === "en" ? "Columns" : "Tuỳ chỉnh cột");

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
      >
        <Columns3 className="h-3.5 w-3.5" strokeWidth={1.75} />
        <span>{btnText}</span>
        {layout.isCustomized && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-64 rounded-lg border border-border bg-surface p-2 shadow-xl">
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <span className="text-[11px] font-medium text-muted">
              {lang === "en" ? "Visibility, order & width" : "Hiện / ẩn & thứ tự cột"}
            </span>
            {layout.isCustomized && (
              <button
                type="button"
                onClick={() => layout.resetLayout()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                {lang === "en" ? "Reset" : "Đặt lại"}
              </button>
            )}
          </div>

          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {layout.orderedColumns.map((col, idx) => {
              const visible = !layout.hiddenSet.has(col.key);
              const w = layout.widths[col.key] ?? col.defaultWidth;
              return (
                <div
                  key={col.key}
                  className="flex items-center justify-between gap-1.5 rounded-md px-1.5 py-1 text-xs hover:bg-surface-hover"
                >
                  <label
                    className={`flex min-w-0 flex-1 items-center gap-2 ${
                      col.locked ? "cursor-default opacity-80" : "cursor-pointer"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={visible}
                      disabled={col.locked}
                      onChange={() => layout.toggleColumn(col.key)}
                      className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="truncate text-foreground">
                      {col.label}
                    </span>
                  </label>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <span className="mr-1 font-mono text-[10px] text-muted tabular-nums">
                      {w}px
                    </span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => layout.moveColumn(col.key, -1)}
                      title={lang === "en" ? "Move left" : "Đẩy sang trái"}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-surface-subtle hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === layout.orderedColumns.length - 1}
                      onClick={() => layout.moveColumn(col.key, 1)}
                      title={lang === "en" ? "Move right" : "Đẩy sang phải"}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-surface-subtle hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-2 border-t border-border pt-1.5 text-[10.5px] text-muted">
            {lang === "en"
              ? "Drag column edge to resize · Drag header to reorder."
              : "Kéo mép tiêu đề cột để chỉnh độ rộng · Kéo tiêu đề để đổi vị trí."}
          </p>
        </div>
      )}
    </div>
  );
}

interface TableColGroupProps {
  layout: TableLayoutController;
  trailingActionWidth?: number;
}

export function TableColGroup({
  layout,
  trailingActionWidth,
}: TableColGroupProps) {
  return (
    <colgroup>
      {layout.visibleColumns.map((col) => (
        <col
          key={col.key}
          style={{ width: `${layout.widths[col.key] ?? col.defaultWidth}px` }}
        />
      ))}
      {trailingActionWidth ? (
        <col style={{ width: `${trailingActionWidth}px` }} />
      ) : null}
    </colgroup>
  );
}

interface ResizableThProps {
  column: TableColumnSpec;
  layout: TableLayoutController;
  draggingKey: string | null;
  onDragKeyChange: (key: string | null) => void;
  className?: string;
}

export function ResizableTh({
  column,
  layout,
  draggingKey,
  onDragKeyChange,
  className = "px-4 py-2.5",
}: ResizableThProps) {
  const { lang } = useI18n();
  const [resizing, setResizing] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const width = layout.widths[column.key] ?? column.defaultWidth;
  const alignClass =
    column.align === "right"
      ? "text-right"
      : column.align === "center"
        ? "text-center"
        : "text-left";

  function handleResizeStart(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = width;
    setResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function onMove(ev: PointerEvent) {
      layout.setWidth(column.key, startWidth + (ev.clientX - startX));
    }

    function onUp() {
      setResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  return (
    <th
      draggable={!resizing}
      onDragStart={(e) => {
        if (resizing) {
          e.preventDefault();
          return;
        }
        onDragKeyChange(column.key);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", column.key);
      }}
      onDragOver={(e) => {
        if (!draggingKey || draggingKey === column.key) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const source = draggingKey || e.dataTransfer.getData("text/plain");
        if (source && source !== column.key) {
          layout.reorderColumn(source, column.key);
        }
        onDragKeyChange(null);
      }}
      onDragEnd={() => {
        setDragOver(false);
        onDragKeyChange(null);
      }}
      className={`group/th relative select-none whitespace-nowrap font-medium ${alignClass} ${className} ${
        dragOver
          ? "bg-accent-soft ring-1 ring-inset ring-[var(--accent-border)]"
          : ""
      }`}
    >
      <span
        className={`inline-flex max-w-full cursor-grab items-center gap-1 active:cursor-grabbing ${
          column.align === "right" ? "flex-row-reverse" : ""
        }`}
      >
        <GripVertical
          className="h-3 w-3 shrink-0 text-muted opacity-0 transition-opacity group-hover/th:opacity-100"
          strokeWidth={1.75}
        />
        <span className="truncate">{column.label}</span>
      </span>

      {/* Column width resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title={
          lang === "en"
            ? "Drag to resize · Double-click to reset"
            : "Kéo để chỉnh độ rộng · Nhấp đúp để đặt lại"
        }
        onPointerDown={handleResizeStart}
        onDoubleClick={(e) => {
          e.stopPropagation();
          layout.resetWidth(column.key);
        }}
        className="absolute bottom-0 right-0 top-0 z-10 flex w-2.5 translate-x-1/2 cursor-col-resize items-center justify-center"
      >
        <span
          className={`h-4/6 w-[2px] rounded-full transition-colors ${
            resizing
              ? "bg-[var(--accent)]"
              : "bg-transparent group-hover/th:bg-border-strong"
          }`}
        />
      </div>
    </th>
  );
}
