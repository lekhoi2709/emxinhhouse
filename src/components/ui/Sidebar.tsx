import { ReactNode } from "react";
import {
  Boxes,
  FileSpreadsheet,
  Package,
  Settings,
  ShoppingBag,
  Tag,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { ThemeMode } from "@/lib/theme";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";

export type NavSection =
  | "batches"
  | "products"
  | "inventory"
  | "sales"
  | "imports"
  | "settings";

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  workspaceConfigured: boolean;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
}

export function Sidebar({
  active,
  onSelect,
  workspaceConfigured,
  themeMode,
  onThemeChange,
}: SidebarProps) {
  const { t } = useI18n();

  const navItems: {
    id: NavSection;
    label: string;
    icon: ReactNode;
    stage?: string;
  }[] = [
    { id: "batches", label: t.nav.batches, icon: <Package className="h-4 w-4" strokeWidth={1.75} /> },
    { id: "products", label: t.nav.products, icon: <Tag className="h-4 w-4" strokeWidth={1.75} /> },
    { id: "inventory", label: t.nav.inventory, icon: <Boxes className="h-4 w-4" strokeWidth={1.75} /> },
    { id: "sales", label: t.nav.sales, icon: <ShoppingBag className="h-4 w-4" strokeWidth={1.75} /> },
    { id: "imports", label: t.nav.imports, icon: <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />, stage: t.nav.stageShort(4) },
    { id: "settings", label: t.nav.settings, icon: <Settings className="h-4 w-4" strokeWidth={1.75} /> },
  ];

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-[#e7e2dc] bg-[#f5f2ee] px-3 py-5 dark:border-[#2b2825] dark:bg-[#161513]">
      <div className="px-2.5 pb-5">
        <h1 className="text-[15px] font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
          {t.app.title}
        </h1>
        <p className="mt-0.5 text-xs text-[#6f6861] dark:text-[#9c948b]">
          {t.app.subtitle}
        </p>
      </div>

      <nav className="flex-1 space-y-1" aria-label={t.nav.ariaLabel}>
        {navItems.map((item) => {
          const isActive = active === item.id;
          const disabled = !workspaceConfigured && item.id !== "settings";
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13.5px] font-medium transition ${
                isActive
                  ? "bg-white text-[#9f3b49] shadow-xs ring-1 ring-[#e7e2dc] dark:bg-[#23211e] dark:text-[#e68a98] dark:ring-[#3a3632]"
                  : "text-[#4a4540] hover:bg-[#ece8e2] hover:text-[#1f1d1b] dark:text-[#b5aea6] dark:hover:bg-[#22201d] dark:hover:text-[#f5f2ee]"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.stage && (
                <span className="text-[11px] font-normal text-[#8c847b] dark:text-[#787169]">
                  {item.stage}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-4 space-y-3 border-t border-[#e7e2dc] pt-4 dark:border-[#2b2825]">
        <LanguageToggle />
        <ThemeToggle mode={themeMode} onChange={onThemeChange} />
      </div>
    </aside>
  );
}
