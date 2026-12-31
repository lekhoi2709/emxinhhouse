import { Monitor, Moon, Sun } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { ThemeMode } from "@/lib/theme";

interface ThemeToggleProps {
  mode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}

export function ThemeToggle({ mode, onChange }: ThemeToggleProps) {
  const { t } = useI18n();

  const options: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "light", label: t.theme.light, icon: Sun },
    { value: "dark", label: t.theme.dark, icon: Moon },
    { value: "system", label: t.theme.system, icon: Monitor },
  ];

  return (
    <div
      className="grid w-full grid-cols-3 items-center rounded-lg border border-[#e0d9d0] bg-[#ece7e1] p-0.5 dark:border-[#322e2a] dark:bg-[#1e1c1a]"
      role="group"
      aria-label={t.theme.ariaLabel}
    >
      {options.map(({ value, label, icon: Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            title={label}
            aria-label={label}
            onClick={() => onChange(value)}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11.5px] font-medium transition ${
              active
                ? "bg-white text-[#1f1d1b] shadow-xs dark:bg-[#2c2926] dark:text-[#f5f2ee]"
                : "text-[#6f6861] hover:text-[#1f1d1b] dark:text-[#9c948b] dark:hover:text-[#f5f2ee]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
