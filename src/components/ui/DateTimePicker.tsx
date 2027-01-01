import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface DateTimePickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  mode?: "datetime" | "date";
  placeholder?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseIsoParts(value: string): {
  year: number;
  month: number; // 0-indexed
  day: number;
  hour: number;
  minute: number;
} | null {
  if (!value) return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]) - 1,
    day: Number(m[3]),
    hour: m[4] ? Number(m[4]) : 0,
    minute: m[5] ? Number(m[5]) : 0,
  };
}

function formatDisplay(
  value: string,
  mode: "datetime" | "date"
): string | null {
  const p = parseIsoParts(value);
  if (!p) return null;
  const datePart = `${pad2(p.day)}/${pad2(p.month + 1)}/${p.year}`;
  if (mode === "date") return datePart;
  return `${datePart}  ${pad2(p.hour)}:${pad2(p.minute)}`;
}

/**
 * Clean shadcn/ui-style Date / DateTime Picker popover (Calendar grid + Time input).
 * Emits standard ISO local strings: "YYYY-MM-DDTHH:mm" (datetime) or "YYYY-MM-DD" (date).
 */
export function DateTimePicker({
  value,
  onChange,
  mode = "datetime",
  placeholder,
}: DateTimePickerProps) {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const parsed = useMemo(() => parseIsoParts(value), [value]);
  const now = new Date();
  const [viewYear, setViewYear] = useState(parsed?.year ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed?.month ?? now.getMonth());
  const [timeStr, setTimeStr] = useState(
    parsed ? `${pad2(parsed.hour)}:${pad2(parsed.minute)}` : `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
  );

  useEffect(() => {
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
      setTimeStr(`${pad2(parsed.hour)}:${pad2(parsed.minute)}`);
    }
  }, [parsed]);

  const updatePosition = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 264;
    const popH = mode === "datetime" ? 316 : 292;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < popH + gap && rect.top > popH + gap;
    const top = openUp
      ? Math.max(8, rect.top - popH - gap)
      : Math.min(window.innerHeight - popH - 8, rect.bottom + gap);
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left));
    setPopoverPos({ top, left });
  }, [mode]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (
        rootRef.current?.contains(target) ||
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
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    // Monday-first grid (0 = Mon .. 6 = Sun)
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  function emitDate(year: number, month: number, day: number, time = timeStr) {
    const datePart = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    if (mode === "date") {
      onChange(datePart);
      setOpen(false);
    } else {
      const [hh = "00", mm = "00"] = time.split(":");
      onChange(`${datePart}T${pad2(Number(hh) || 0)}:${pad2(Number(mm) || 0)}`);
    }
  }

  function handleTimeChange(nextTime: string) {
    setTimeStr(nextTime);
    if (parsed) {
      emitDate(parsed.year, parsed.month, parsed.day, nextTime);
    } else {
      const d = new Date();
      emitDate(d.getFullYear(), d.getMonth(), d.getDate(), nextTime);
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

  function selectNow() {
    const d = new Date();
    const t = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setTimeStr(t);
    emitDate(d.getFullYear(), d.getMonth(), d.getDate(), t);
    if (mode === "datetime") setOpen(false);
  }

  const display = formatDisplay(value, mode);
  const weekHeaders =
    lang === "en"
      ? ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
      : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    lang === "en" ? "en-US" : "vi-VN",
    { month: "long", year: "numeric" }
  );

  const todayY = now.getFullYear();
  const todayM = now.getMonth();
  const todayD = now.getDate();

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-border-strong/90 bg-surface px-3 text-left text-xs shadow-2xs transition-colors hover:bg-surface-hover focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 ${
          display ? "text-foreground" : "text-muted"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} />
          <span className="truncate tabular-nums">
            {display ??
              placeholder ??
              (mode === "date"
                ? lang === "en"
                  ? "Pick a date"
                  : "Chọn ngày"
                : lang === "en"
                  ? "Pick date & time"
                  : "Chọn ngày & giờ")}
          </span>
        </span>
        {display && (
          <span
            role="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-subtle hover:text-foreground"
            title={lang === "en" ? "Clear" : "Xoá"}
          >
            <X className="h-3 w-3" strokeWidth={2} />
          </span>
        )}
      </button>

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
            className="animate-modal-in fixed z-[75] w-[268px] rounded-2xl border border-border/90 bg-surface p-3.5"
          >
            {/* Month Header */}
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

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-0.5 text-center text-xs tabular-nums">
              {calendarCells.map((day, idx) => {
                if (day == null) return <span key={idx} className="h-7" />;
                const isSelected =
                  parsed?.year === viewYear &&
                  parsed?.month === viewMonth &&
                  parsed?.day === day;
                const isToday =
                  todayY === viewYear && todayM === viewMonth && todayD === day;

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => emitDate(viewYear, viewMonth, day)}
                    className={`inline-flex h-7 w-full items-center justify-center rounded-lg text-xs transition-colors ${
                      isSelected
                        ? "btn-accent font-medium"
                        : isToday
                          ? "bg-surface-subtle font-semibold text-foreground hover:bg-surface-hover"
                          : "text-subtle hover:bg-surface-hover hover:text-foreground"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Time input + Footer actions */}
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
              {mode === "datetime" ? (
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
                  <input
                    type="time"
                    value={timeStr}
                    onChange={(e) => handleTimeChange(e.target.value)}
                    className="h-7 rounded-lg border border-border-strong/90 bg-surface px-1.5 font-mono text-xs text-foreground outline-none focus:border-accent"
                  />
                </div>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={selectNow}
                  className="inline-flex h-7 items-center rounded-lg border border-border-strong/90 bg-surface px-2.5 text-[11px] font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                >
                  {mode === "date"
                    ? lang === "en"
                      ? "Today"
                      : "Hôm nay"
                    : lang === "en"
                      ? "Now"
                      : "Bây giờ"}
                </button>
                {mode === "datetime" && (
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="btn-accent inline-flex h-7 items-center rounded-lg px-2.5 text-[11px] font-medium"
                  >
                    {lang === "en" ? "Done" : "Xong"}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
