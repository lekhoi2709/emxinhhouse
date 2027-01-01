import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Columns3,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { TableColumnSpec, TableLayoutController } from "@/lib/tableLayout";

interface TableLayoutPickerProps {
  layout: TableLayoutController;
  label?: string;
  uiSize?: "default" | "sm";
  compact?: "never" | "responsive" | "always";
}

export function TableLayoutPicker({
  layout,
  label,
  uiSize = "sm",
  compact = "never",
}: TableLayoutPickerProps) {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 272;
    const popH = 360;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < popH + gap && rect.top > popH + gap;
    const top = openUp
      ? Math.max(8, rect.top - popH - gap)
      : Math.min(window.innerHeight - popH - 8, rect.bottom + gap);
    const left = Math.max(
      8,
      Math.min(window.innerWidth - popW - 8, rect.right - popW)
    );
    setPos({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    }
    window.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open, updatePos]);

  const btnText = label ?? (lang === "en" ? "Columns" : "Tuỳ chỉnh cột");
  const sizeCls =
    compact === "always"
      ? uiSize === "default"
        ? "h-9 w-9 justify-center px-0"
        : "h-8 w-8 justify-center px-0"
      : compact === "responsive"
        ? uiSize === "default"
          ? "h-9 w-9 justify-center px-0 2xl:w-auto 2xl:px-3"
          : "h-8 w-8 justify-center px-0 2xl:w-auto 2xl:px-2.5"
        : uiSize === "default"
          ? "h-9 px-3"
          : "h-8 px-2.5";

  return (
    <div className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={btnText}
        aria-label={btnText}
        className={cn(
          "relative inline-flex items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground",
          sizeCls
        )}
      >
        <Columns3 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        {compact !== "always" && (
          <span
            className={cn(
              "whitespace-nowrap",
              compact === "responsive" && "hidden 2xl:inline"
            )}
          >
            {btnText}
          </span>
        )}
        {layout.isCustomized && (
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full bg-[var(--accent)]",
              compact === "always" && "absolute right-1.5 top-1.5",
              compact === "responsive" && "absolute right-1.5 top-1.5 2xl:static"
            )}
            aria-hidden="true"
          />
        )}
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              boxShadow: "var(--shadow-modal)",
            }}
            className="animate-modal-in fixed z-[75] w-[272px] rounded-2xl border border-border/90 bg-surface p-2.5"
          >
            <div className="mb-1.5 flex items-center justify-between px-1.5">
              <span className="text-[11px] font-medium text-muted">
                {lang === "en"
                  ? "Visibility, order & width"
                  : "Hiện / ẩn & thứ tự cột"}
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
                        col.locked
                          ? "cursor-default opacity-80"
                          : "cursor-pointer"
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
          </div>,
          document.body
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

export interface SortState {
  key: string;
  dir: "asc" | "desc";
}

export function useTableSort(initial: SortState | null = null) {
  const [sort, setSort] = useState<SortState | null>(initial);
  const toggleSort = (key: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  };
  return { sort, toggleSort, setSort };
}

interface ResizableThProps {
  column: TableColumnSpec;
  layout: TableLayoutController;
  draggingKey: string | null;
  onDragKeyChange: (key: string | null) => void;
  className?: string;
  sortable?: boolean;
  sort?: SortState | null;
  onSort?: (key: string) => void;
}

export function ResizableTh({
  column,
  layout,
  draggingKey,
  onDragKeyChange,
  className = "px-4 py-2.5",
  sortable = false,
  sort = null,
  onSort,
}: ResizableThProps) {
  const { lang } = useI18n();
  const thRef = useRef<HTMLTableCellElement | null>(null);
  const [resizing, setResizing] = useState(false);
  const [ghostPos, setGhostPos] = useState<{ x: number; y: number } | null>(null);

  const width = layout.widths[column.key] ?? column.defaultWidth;
  const isSelfDragging = draggingKey === column.key;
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

  function handleReorderPointerDown(e: React.PointerEvent<HTMLTableCellElement>) {
    if (e.button !== 0 || resizing) return;
    // Ignore if initiated on resize handle
    if ((e.target as HTMLElement).closest("[data-resize-handle]")) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const rowEl = thRef.current?.closest("tr");
    let started = false;
    let currentTarget: string | null = null;
    let highlightedEl: HTMLElement | null = null;

    function clearHighlight() {
      if (highlightedEl) {
        highlightedEl.removeAttribute("data-col-drop");
        highlightedEl = null;
      }
    }

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!started) {
        if (Math.hypot(dx, dy) < 6) return;
        started = true;
        onDragKeyChange(column.key);
        document.body.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
      }

      setGhostPos({ x: ev.clientX, y: ev.clientY });

      if (!rowEl) return;
      const cells = Array.from(
        rowEl.querySelectorAll<HTMLElement>("th[data-col-key]")
      );
      let foundKey: string | null = null;
      let foundEl: HTMLElement | null = null;
      for (const cell of cells) {
        const rect = cell.getBoundingClientRect();
        if (ev.clientX >= rect.left && ev.clientX <= rect.right) {
          const key = cell.getAttribute("data-col-key");
          if (key && key !== column.key) {
            foundKey = key;
            foundEl = cell;
          }
          break;
        }
      }

      if (foundEl !== highlightedEl) {
        clearHighlight();
        if (foundEl) {
          const fromIdx = layout.visibleColumns.findIndex(
            (c) => c.key === column.key
          );
          const toIdx = layout.visibleColumns.findIndex(
            (c) => c.key === foundKey
          );
          foundEl.setAttribute(
            "data-col-drop",
            toIdx > fromIdx ? "right" : "left"
          );
          highlightedEl = foundEl;
        }
      }
      currentTarget = foundKey;
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      clearHighlight();
      setGhostPos(null);
      if (started) {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        if (currentTarget && currentTarget !== column.key) {
          layout.reorderColumn(column.key, currentTarget);
        }
        onDragKeyChange(null);
      } else if (sortable && onSort) {
        onSort(column.key);
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const activeDir = sort && sort.key === column.key ? sort.dir : null;

  return (
    <>
      <th
        ref={thRef}
        data-col-key={column.key}
        onPointerDown={handleReorderPointerDown}
        aria-sort={
          activeDir === "asc"
            ? "ascending"
            : activeDir === "desc"
              ? "descending"
              : undefined
        }
        className={`group/th relative select-none whitespace-nowrap font-medium transition-colors ${alignClass} ${className} ${
          isSelfDragging ? "opacity-45" : ""
        } ${
          sortable
            ? "cursor-pointer hover:text-foreground"
            : "cursor-grab active:cursor-grabbing"
        } data-[col-drop=left]:bg-accent-soft data-[col-drop=left]:shadow-[inset_2px_0_0_var(--accent)] data-[col-drop=right]:bg-accent-soft data-[col-drop=right]:shadow-[inset_-2px_0_0_var(--accent)]`}
      >
        <span
          className={`inline-flex max-w-full items-center gap-1 ${
            column.align === "right" ? "flex-row-reverse" : ""
          }`}
        >
          <GripVertical
            className="h-3 w-3 shrink-0 text-muted opacity-0 transition-opacity group-hover/th:opacity-100"
            strokeWidth={1.75}
          />
          <span className="truncate">{column.label}</span>
          {sortable && activeDir === "asc" && (
            <ArrowUp className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} />
          )}
          {sortable && activeDir === "desc" && (
            <ArrowDown className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} />
          )}
        </span>

        {/* Column width resize handle */}
        <div
          data-resize-handle="true"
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
          className="absolute bottom-0 right-0 top-0 z-10 flex w-3 translate-x-1/2 cursor-col-resize items-center justify-center"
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

      {ghostPos &&
        createPortal(
          <div
            style={{
              left: `${ghostPos.x + 12}px`,
              top: `${ghostPos.y - 14}px`,
            }}
            className="pointer-events-none fixed z-[90] inline-flex items-center gap-1.5 rounded-md border border-accent-soft bg-surface px-2.5 py-1 text-xs font-medium text-foreground shadow-lg"
          >
            <GripVertical className="h-3 w-3 text-accent" strokeWidth={1.75} />
            <span>{column.label}</span>
          </div>,
          document.body
        )}
    </>
  );
}
