import { Calendar } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export type DatePreset = "all" | "today" | "week" | "month" | "custom";

export interface DateRangeValue {
  preset: DatePreset;
  from: string | null;
  to: string | null;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function rangeFromPreset(preset: Exclude<DatePreset, "custom">): DateRangeValue {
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

  const presets: { id: DatePreset; vi: string; en: string }[] = [
    { id: "all", vi: "Tất cả", en: "All" },
    { id: "today", vi: "Hôm nay", en: "Today" },
    { id: "week", vi: "7 ngày", en: "7 days" },
    { id: "month", vi: "Tháng này", en: "This month" },
    { id: "custom", vi: "Tuỳ chọn", en: "Custom" },
  ];

  function selectPreset(p: DatePreset) {
    if (p === "custom") {
      const fallback = value.from && value.to ? value : rangeFromPreset("month");
      onChange({ preset: "custom", from: fallback.from, to: fallback.to });
      return;
    }
    onChange(rangeFromPreset(p));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className={`inline-flex ${hCls} items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs`}
      >
        {presets.map((p) => {
          const active = value.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p.id)}
              className={`inline-flex h-full items-center gap-1 rounded-lg px-2.5 font-medium transition-all ${
                active
                  ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {p.id === "custom" && (
                <Calendar className="h-3 w-3" strokeWidth={1.75} />
              )}
              <span>{lang === "en" ? p.en : p.vi}</span>
            </button>
          );
        })}
      </div>

      {value.preset === "custom" && (
        <div className="flex items-center gap-1.5 text-xs">
          <input
            type="date"
            value={value.from ?? ""}
            onChange={(e) =>
              onChange({
                preset: "custom",
                from: e.target.value || null,
                to: value.to,
              })
            }
            className={`${hCls} rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-accent/15`}
          />
          <span className="text-muted">→</span>
          <input
            type="date"
            value={value.to ?? ""}
            onChange={(e) =>
              onChange({
                preset: "custom",
                from: value.from,
                to: e.target.value || null,
              })
            }
            className={`${hCls} rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-accent/15`}
          />
        </div>
      )}
    </div>
  );
}
