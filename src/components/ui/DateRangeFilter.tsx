import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export type DatePreset = "all" | "today" | "week" | "month" | "custom";

export interface DateRangeValue {
  preset: DatePreset;
  from: string | null;
  to: string | null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseIsoDate(iso: string | null): {
  year: number;
  month: number;
  day: number;
} | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function formatFullDate(iso: string | null): string {
  const p = parseIsoDate(iso);
  if (!p) return "—";
  return `${pad2(p.day)}/${pad2(p.month + 1)}/${p.year}`;
}

function formatCompactRange(from: string | null, to: string | null): string {
  const f = parseIsoDate(from);
  const t = parseIsoDate(to);
  if (!f && !t) return "";
  if (f && (!t || from === to)) {
    return `${pad2(f.day)}/${pad2(f.month + 1)}/${f.year}`;
  }
  if (f && t) {
    if (f.year === t.year) {
      return `${pad2(f.day)}/${pad2(f.month + 1)} – ${pad2(t.day)}/${pad2(t.month + 1)}`;
    }
    return `${pad2(f.day)}/${pad2(f.month + 1)}/${String(f.year).slice(-2)} – ${pad2(t.day)}/${pad2(t.month + 1)}/${String(t.year).slice(-2)}`;
  }
  return formatFullDate(t ? to : from);
}

export function rangeFromPreset(
  preset: Exclude<DatePreset, "custom">
): DateRangeValue {
  const now = new Date();
  const today = toIsoDate(now);
  if (preset === "all") {
    return { preset: "all", from: null, to: null };
  }
  if (preset === "today") {
    return { preset: "today", from: today, to: today };
  }
  if (preset === "week") {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    return { preset: "week", from: toIsoDate(start), to: today };
  }
  // month
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { preset: "month", from: toIsoDate(start), to: today };
}

interface DateRangeFilterProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  size?: "default" | "sm";
}

export function DateRangeFilter({
  value,
  onChange,
  size = "sm",
}: DateRangeFilterProps) {
  const { lang } = useI18n();
  const hCls = size === "default" ? "h-9" : "h-8";

  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [picking, setPicking] = useState<"from" | "to">("from");
  const [draftFrom, setDraftFrom] = useState<string | null>(value.from);
  const [draftTo, setDraftTo] = useState<string | null>(value.to);
  const [hoverIso, setHoverIso] = useState<string | null>(null);

  const now = new Date();
  const initialRef = parseIsoDate(value.from ?? value.to);
  const [viewYear, setViewYear] = useState(
    initialRef?.year ?? now.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState(
    initialRef?.month ?? now.getMonth()
  );

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const commitDraftIfHalfPicked = useCallback(() => {
    if (draftFrom && !draftTo) {
      setDraftTo(draftFrom);
      onChange({ preset: "custom", from: draftFrom, to: draftFrom });
    }
  }, [draftFrom, draftTo, onChange]);

  const closePopover = useCallback(() => {
    commitDraftIfHalfPicked();
    setHoverIso(null);
    setOpen(false);
  }, [commitDraftIfHalfPicked]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 286;
    const popH = 352;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < popH + gap && rect.top > popH + gap;
    const top = openUp
      ? Math.max(8, rect.top - popH - gap)
      : Math.min(window.innerHeight - popH - 8, rect.bottom + gap);
    // Align popover right edge with trigger right edge so it never overflows right viewport
    const idealLeft = rect.right - popW;
    const left = Math.max(
      8,
      Math.min(window.innerWidth - popW - 8, idealLeft)
    );
    setPopoverPos({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    function onDocMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      closePopover();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
      }
    }
    window.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition, closePopover]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7; // Monday-first
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const presets: { id: DatePreset; vi: string; en: string }[] = [
    { id: "all", vi: "Tất cả", en: "All" },
    { id: "today", vi: "Hôm nay", en: "Today" },
    { id: "week", vi: "7 ngày", en: "7 days" },
    { id: "month", vi: "Tháng này", en: "This month" },
    { id: "custom", vi: "Tuỳ chọn", en: "Custom" },
  ];

  function selectPreset(p: DatePreset) {
    if (p === "custom") {
      if (value.preset === "custom" && open) {
        closePopover();
        return;
      }
      const fallback =
        value.from && value.to ? value : rangeFromPreset("month");
      const from = fallback.from;
      const to = fallback.to;
      setDraftFrom(from);
      setDraftTo(to);
      setPicking("from");
      const refDate = parseIsoDate(from ?? to);
      if (refDate) {
        setViewYear(refDate.year);
        setViewMonth(refDate.month);
      }
      if (value.preset !== "custom") {
        onChange({ preset: "custom", from, to });
      }
      setOpen(true);
      return;
    }
    setOpen(false);
    onChange(rangeFromPreset(p));
  }

  function handleDayClick(day: number) {
    const clickedIso = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(day)}`;
    if (picking === "from" || !draftFrom) {
      setDraftFrom(clickedIso);
      setDraftTo(null);
      setPicking("to");
    } else {
      const [start, end] =
        clickedIso < draftFrom
          ? [clickedIso, draftFrom]
          : [draftFrom, clickedIso];
      setDraftFrom(start);
      setDraftTo(end);
      setPicking("from");
      onChange({ preset: "custom", from: start, to: end });
    }
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function pickTodayRange() {
    const d = new Date();
    const iso = toIsoDate(d);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setDraftFrom(iso);
    setDraftTo(iso);
    setPicking("from");
    onChange({ preset: "custom", from: iso, to: iso });
  }

  // Visual preview bounds while hovering end date
  const previewEnd =
    picking === "to" && draftFrom && hoverIso ? hoverIso : draftTo;
  const rangeStart =
    draftFrom && previewEnd && previewEnd < draftFrom ? previewEnd : draftFrom;
  const rangeEnd =
    draftFrom && previewEnd && previewEnd < draftFrom ? draftFrom : previewEnd;

  const weekHeaders =
    lang === "en"
      ? ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
      : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    lang === "en" ? "en-US" : "vi-VN",
    { month: "long", year: "numeric" }
  );

  const todayIso = toIsoDate(now);
  const customRangeLabel =
    value.preset === "custom" ? formatCompactRange(value.from, value.to) : "";

  return (
    <div className="inline-flex items-center">
      <div
        className={`inline-flex ${hCls} items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs`}
      >
        {presets.map((p) => {
          const active = value.preset === p.id;
          const isCustom = p.id === "custom";
          return (
            <button
              key={p.id}
              ref={isCustom ? triggerRef : undefined}
              type="button"
              onClick={() => selectPreset(p.id)}
              className={`inline-flex h-full items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 font-medium transition-all ${
                active
                  ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {isCustom && (
                <Calendar
                  className={`h-3 w-3 shrink-0 ${active ? "text-accent" : ""}`}
                  strokeWidth={1.75}
                />
              )}
              <span className={isCustom && customRangeLabel ? "tabular-nums" : ""}>
                {isCustom && customRangeLabel
                  ? customRangeLabel
                  : lang === "en"
                    ? p.en
                    : p.vi}
              </span>
            </button>
          );
        })}
      </div>

      {open &&
        popoverPos &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              boxShadow: "var(--shadow-modal)",
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-modal-in fixed z-[75] w-[286px] rounded-2xl border border-border/90 bg-surface p-3.5"
          >
            {/* Start / End indicator pills */}
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPicking("from");
                  const p = parseIsoDate(draftFrom);
                  if (p) {
                    setViewYear(p.year);
                    setViewMonth(p.month);
                  }
                }}
                className={`rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                  picking === "from"
                    ? "border-accent bg-accent-soft/60"
                    : "border-border/80 bg-surface-subtle/60 hover:bg-surface-hover"
                }`}
              >
                <span className="block text-[10px] font-medium text-muted">
                  {lang === "en" ? "From" : "Từ ngày"}
                </span>
                <span className="mt-0.5 block text-xs font-medium tabular-nums text-foreground">
                  {formatFullDate(draftFrom)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPicking("to");
                  const p = parseIsoDate(draftTo ?? draftFrom);
                  if (p) {
                    setViewYear(p.year);
                    setViewMonth(p.month);
                  }
                }}
                className={`rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                  picking === "to"
                    ? "border-accent bg-accent-soft/60"
                    : "border-border/80 bg-surface-subtle/60 hover:bg-surface-hover"
                }`}
              >
                <span className="block text-[10px] font-medium text-muted">
                  {lang === "en" ? "To" : "Đến ngày"}
                </span>
                <span className="mt-0.5 block text-xs font-medium tabular-nums text-foreground">
                  {formatFullDate(
                    picking === "to" && hoverIso ? hoverIso : draftTo
                  )}
                </span>
              </button>
            </div>

            {/* Month Navigation */}
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={prevMonth}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/80 text-subtle hover:bg-surface-hover hover:text-foreground"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <span className="font-display text-[13px] font-medium capitalize text-foreground">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/80 text-subtle hover:bg-surface-hover hover:text-foreground"
                aria-label="Next month"
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Weekday Labels */}
            <div className="mb-1 grid grid-cols-7 text-center text-[10.5px] font-medium text-muted">
              {weekHeaders.map((d) => (
                <span key={d} className="py-1">
                  {d}
                </span>
              ))}
            </div>

            {/* Day Grid with Range Highlight */}
            <div
              onMouseLeave={() => setHoverIso(null)}
              className="grid grid-cols-7 gap-y-0.5 text-center text-xs tabular-nums"
            >
              {calendarCells.map((day, idx) => {
                if (day == null) return <span key={idx} className="h-7" />;
                const iso = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(day)}`;
                const isStart = rangeStart === iso;
                const isEnd = rangeEnd === iso;
                const isEdge = isStart || isEnd;
                const isInRange =
                  Boolean(rangeStart && rangeEnd) &&
                  iso > rangeStart! &&
                  iso < rangeEnd!;
                const isToday = iso === todayIso;

                return (
                  <button
                    key={iso}
                    type="button"
                    onMouseEnter={() => {
                      if (picking === "to") setHoverIso(iso);
                    }}
                    onClick={() => handleDayClick(day)}
                    className={`inline-flex h-7 w-full items-center justify-center text-xs transition-colors ${
                      isEdge
                        ? "btn-accent rounded-lg font-medium"
                        : isInRange
                          ? "bg-accent-soft text-accent font-medium"
                          : isToday
                            ? "rounded-lg bg-surface-subtle font-semibold text-foreground hover:bg-surface-hover"
                            : "rounded-lg text-subtle hover:bg-surface-hover hover:text-foreground"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Footer Actions */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/80 pt-2.5">
              <button
                type="button"
                onClick={pickTodayRange}
                className="inline-flex h-7 items-center rounded-lg border border-border-strong/90 bg-surface px-2.5 text-[11px] font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                {lang === "en" ? "Today" : "Hôm nay"}
              </button>
              <button
                type="button"
                onClick={closePopover}
                className="btn-accent inline-flex h-7 items-center rounded-lg px-3 text-[11px] font-medium"
              >
                {lang === "en" ? "Done" : "Xong"}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
