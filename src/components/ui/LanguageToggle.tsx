import { Languages } from "lucide-react";
import { Lang, useI18n } from "@/lib/i18n";

export function LanguageToggle() {
  const { lang, setLang, t } = useI18n();

  const options: { value: Lang; label: string }[] = [
    { value: "vi", label: "VI" },
    { value: "en", label: "EN" },
  ];

  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <span className="inline-flex items-center gap-1.5 text-xs text-[#6f6861] dark:text-[#9c948b]">
        <Languages className="h-3.5 w-3.5" strokeWidth={1.75} />
        {t.lang.label}
      </span>
      <div
        className="inline-flex items-center rounded-lg border border-[#e0d9d0] bg-[#ece7e1] p-0.5 dark:border-[#322e2a] dark:bg-[#1e1c1a]"
        role="group"
        aria-label={t.lang.ariaLabel}
      >
        {options.map((opt) => {
          const active = lang === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setLang(opt.value)}
              className={`rounded-md px-2 py-0.5 text-[11.5px] font-medium transition ${
                active
                  ? "bg-white text-[#1f1d1b] shadow-xs dark:bg-[#2c2926] dark:text-[#f5f2ee]"
                  : "text-[#6f6861] hover:text-[#1f1d1b] dark:text-[#9c948b] dark:hover:text-[#f5f2ee]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
