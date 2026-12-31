import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Boxes,
  Calculator,
  FileSpreadsheet,
  Keyboard,
  Languages,
  LayoutDashboard,
  Moon,
  Package,
  PanelLeft,
  Percent,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Tag,
  Users,
  Wallet,
} from "lucide-react";
import { NavSection, WorkspaceId } from "./Sidebar";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { ThemeMode } from "@/lib/theme";

interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Package;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  workspaceReady: boolean;
  onNavigate: (section: NavSection, workspace?: WorkspaceId) => void;
  onOpenSettings: () => void;
  onOpenOnboarding: () => void;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onOpenShortcuts: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export function CommandPalette({
  open,
  onClose,
  workspaceReady,
  onNavigate,
  onOpenSettings,
  onOpenOnboarding,
  themeMode,
  onThemeChange,
  onOpenShortcuts,
  sidebarCollapsed,
  onToggleSidebar,
}: CommandPaletteProps) {
  const { lang, setLang, t } = useI18n();
  const { prefs, updatePrefs } = usePreferences();
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];
    if (workspaceReady) {
      items.push(
        {
          id: "ws-warehouse",
          label: lang === "en" ? "Workspace: Warehouse & Stock" : "Phân hệ: Xuất / Nhập / Tồn kho",
          icon: Boxes,
          run: () => onNavigate("batches", "warehouse"),
        },
        {
          id: "ws-catalog",
          label: lang === "en" ? "Workspace: Products & Pricing" : "Phân hệ: Quản lý sản phẩm",
          icon: Tag,
          run: () => onNavigate("products", "catalog"),
        },
        {
          id: "ws-finance",
          label: lang === "en" ? "Workspace: Cashflow & Finance" : "Phân hệ: Quản lý thu chi",
          icon: Wallet,
          run: () => onNavigate("cashflow", "finance"),
        },
        {
          id: "nav-dashboard",
          label: lang === "en" ? "Overview & Profit Health" : "Tổng quan & Biên lợi nhuận",
          icon: LayoutDashboard,
          run: () => onNavigate("dashboard", "warehouse"),
        },
        {
          id: "nav-batches",
          label: t.nav.batches,
          icon: Package,
          run: () => onNavigate("batches", "warehouse"),
        },
        {
          id: "nav-inventory",
          label: t.nav.inventory,
          icon: Boxes,
          run: () => onNavigate("inventory", "warehouse"),
        },
        {
          id: "nav-sales",
          label: t.nav.sales,
          icon: ShoppingBag,
          run: () => onNavigate("sales", "warehouse"),
        },
        {
          id: "nav-imports",
          label: t.nav.imports,
          icon: FileSpreadsheet,
          run: () => onNavigate("imports", "warehouse"),
        },
        {
          id: "nav-products",
          label: t.nav.products,
          icon: Tag,
          run: () => onNavigate("products", "catalog"),
        },
        {
          id: "nav-cashflow",
          label: lang === "en" ? "Cashflow Ledger" : "Sổ thu chi",
          icon: Wallet,
          run: () => onNavigate("cashflow", "finance"),
        },
        {
          id: "nav-customers",
          label: lang === "en" ? "Customers" : "Khách hàng",
          icon: Users,
          run: () => onNavigate("customers", "finance"),
        },
        {
          id: "nav-promotions",
          label: lang === "en" ? "Promotions" : "Khuyến mãi",
          icon: Percent,
          run: () => onNavigate("promotions", "catalog"),
        },
        {
          id: "nav-calculator",
          label: lang === "en" ? "Calculator & Custom Formulas" : "Máy tính & Công thức tùy chỉnh",
          icon: Calculator,
          run: () => onNavigate("calculator"),
        },
        {
          id: "act-new",
          label: lang === "en" ? "Create new item in current view" : "Tạo mới tại màn hình hiện tại",
          hint: "N",
          icon: Plus,
          run: () => window.dispatchEvent(new CustomEvent("emxinh:new")),
        }
      );
    }

    items.push(
      {
        id: "toggle-sidebar",
        label: sidebarCollapsed
          ? lang === "en"
            ? "Expand left sidebar"
            : "Mở rộng thanh menu bên trái"
          : lang === "en"
            ? "Collapse left sidebar"
            : "Thu gọn thanh menu bên trái",
        hint: "⌘B",
        icon: PanelLeft,
        run: onToggleSidebar,
      },
      {
        id: "nav-settings",
        label: t.nav.settings,
        hint: "⌘,",
        icon: Settings,
        run: onOpenSettings,
      },
      {
        id: "toggle-density",
        label:
          prefs.density === "compact"
            ? lang === "en"
              ? "Switch to Comfortable density"
              : "Chuyển mật độ Thoáng (Comfortable)"
            : lang === "en"
              ? "Switch to Compact spreadsheet density"
              : "Chuyển mật độ Gọn như Excel (Compact)",
        icon: SlidersHorizontal,
        run: () =>
          updatePrefs({
            density: prefs.density === "compact" ? "comfortable" : "compact",
          }),
      },
      {
        id: "toggle-theme",
        label:
          themeMode === "dark"
            ? lang === "en"
              ? "Switch to Light theme"
              : "Chuyển sang giao diện Sáng"
            : lang === "en"
              ? "Switch to Dark theme"
              : "Chuyển sang giao diện Tối",
        icon: themeMode === "dark" ? Sun : Moon,
        run: () => onThemeChange(themeMode === "dark" ? "light" : "dark"),
      },
      {
        id: "toggle-lang",
        label:
          lang === "vi"
            ? "Switch language to English (EN)"
            : "Chuyển ngôn ngữ sang Tiếng Việt (VI)",
        icon: Languages,
        run: () => setLang(lang === "vi" ? "en" : "vi"),
      },
      {
        id: "open-onboarding",
        label: lang === "en" ? "Open quick start guide" : "Mở hướng dẫn sử dụng",
        icon: BookOpen,
        run: onOpenOnboarding,
      },
      {
        id: "open-shortcuts",
        label: lang === "en" ? "Show keyboard shortcuts" : "Xem bảng phím tắt",
        hint: "?",
        icon: Keyboard,
        run: onOpenShortcuts,
      }
    );
    return items;
  }, [workspaceReady, t, lang, prefs.density, themeMode, sidebarCollapsed, onNavigate, onOpenSettings, onOpenOnboarding, onThemeChange, setLang, updatePrefs, onOpenShortcuts, onToggleSidebar]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  function execute(item: CommandItem) {
    onClose();
    item.run();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && filtered[activeIdx]) {
      e.preventDefault();
      execute(filtered[activeIdx]);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[14vh] backdrop-blur-[2px]"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex h-11 items-center gap-2.5 border-b border-border px-3.5">
          <Search className="h-4 w-4 text-muted" strokeWidth={1.75} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === "en"
                ? "Type a command or search..."
                : "Nhập lệnh hoặc tìm màn hình..."
            }
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
            ESC
          </kbd>
        </div>

        <ul className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-muted">
              {lang === "en" ? "No matching commands." : "Không có lệnh phù hợp."}
            </li>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIdx;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => execute(item)}
                    className={`flex h-9 w-full items-center justify-between rounded-md px-2.5 text-left text-[13px] transition-colors ${
                      active
                        ? "bg-surface-subtle font-medium text-foreground"
                        : "text-subtle hover:bg-surface-hover hover:text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </span>
                    {item.hint && (
                      <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                        {item.hint}
                      </kbd>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
