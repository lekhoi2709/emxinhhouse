import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Boxes,
  Calculator,
  CalendarDays,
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
import type { BatchSummary } from "@/features/batches/api";
import type { CustomerSummary } from "@/features/customers/api";
import type { ProductWithVariants } from "@/features/products/api";
import { NavSection, WorkspaceId } from "./Sidebar";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { ThemeMode } from "@/lib/theme";
import { getCached } from "@/lib/viewCache";

type CommandGroup = "data" | "nav" | "workspace" | "action" | "appearance";

interface CommandItem {
  id: string;
  group: CommandGroup;
  label: string;
  meta?: string;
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
      setTimeout(() => inputRef.current?.focus(), 16);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];
    if (workspaceReady) {
      items.push(
        {
          id: "nav-dashboard",
          group: "nav",
          label: lang === "en" ? "Overview & Profit Health" : "Tổng quan & Biên lợi nhuận",
          icon: LayoutDashboard,
          run: () => onNavigate("dashboard", "warehouse"),
        },
        {
          id: "nav-batches",
          group: "nav",
          label: t.nav.batches,
          icon: Package,
          run: () => onNavigate("batches", "warehouse"),
        },
        {
          id: "nav-inventory",
          group: "nav",
          label: t.nav.inventory,
          icon: Boxes,
          run: () => onNavigate("inventory", "warehouse"),
        },
        {
          id: "nav-sales",
          group: "nav",
          label: t.nav.sales,
          icon: ShoppingBag,
          run: () => onNavigate("sales", "warehouse"),
        },
        {
          id: "nav-imports",
          group: "nav",
          label: t.nav.imports,
          icon: FileSpreadsheet,
          run: () => onNavigate("imports", "warehouse"),
        },
        {
          id: "nav-products",
          group: "nav",
          label: t.nav.products,
          icon: Tag,
          run: () => onNavigate("products", "catalog"),
        },
        {
          id: "nav-promotions",
          group: "nav",
          label: lang === "en" ? "Promotions" : "Khuyến mãi",
          icon: Percent,
          run: () => onNavigate("promotions", "catalog"),
        },
        {
          id: "nav-customers",
          group: "nav",
          label: lang === "en" ? "Customers" : "Khách hàng",
          icon: Users,
          run: () => onNavigate("customers", "catalog"),
        },
        {
          id: "nav-cashflow",
          group: "nav",
          label: lang === "en" ? "Cashflow Ledger" : "Sổ thu chi",
          icon: Wallet,
          run: () => onNavigate("cashflow", "finance"),
        },
        {
          id: "nav-calculator",
          group: "nav",
          label: lang === "en" ? "Calculator & Custom Formulas" : "Máy tính & Công thức",
          icon: Calculator,
          run: () => onNavigate("calculator", "finance"),
        },
        {
          id: "nav-calendar",
          group: "nav",
          label: lang === "en" ? "Shop Calendar & Schedule" : "Lịch vận hành & Sự kiện",
          icon: CalendarDays,
          run: () => onNavigate("calendar", "calendar"),
        },
        {
          id: "ws-warehouse",
          group: "workspace",
          label: lang === "en" ? "Warehouse & Stock" : "Xuất / Nhập / Tồn kho",
          icon: Boxes,
          run: () => onNavigate("dashboard", "warehouse"),
        },
        {
          id: "ws-catalog",
          group: "workspace",
          label: lang === "en" ? "Products & SKUs" : "Quản lý sản phẩm",
          icon: Tag,
          run: () => onNavigate("products", "catalog"),
        },
        {
          id: "ws-finance",
          group: "workspace",
          label: lang === "en" ? "Cashflow & Formulas" : "Quản lý thu chi",
          icon: Wallet,
          run: () => onNavigate("cashflow", "finance"),
        },
        {
          id: "ws-calendar",
          group: "workspace",
          label: lang === "en" ? "Shop Calendar" : "Lịch vận hành",
          icon: CalendarDays,
          run: () => onNavigate("calendar", "calendar"),
        },
        {
          id: "act-new",
          group: "action",
          label: lang === "en" ? "Create new item in current view" : "Tạo mới tại màn hình hiện tại",
          hint: "N",
          icon: Plus,
          run: () => window.dispatchEvent(new CustomEvent("emxinh:new")),
        }
      );
    }

    items.push(
      {
        id: "nav-settings",
        group: "action",
        label: t.nav.settings,
        hint: "⌘,",
        icon: Settings,
        run: onOpenSettings,
      },
      {
        id: "open-onboarding",
        group: "action",
        label: lang === "en" ? "Open quick start guide" : "Mở hướng dẫn sử dụng",
        icon: BookOpen,
        run: onOpenOnboarding,
      },
      {
        id: "open-shortcuts",
        group: "action",
        label: lang === "en" ? "Show keyboard shortcuts" : "Xem bảng phím tắt",
        hint: "?",
        icon: Keyboard,
        run: onOpenShortcuts,
      },
      {
        id: "toggle-sidebar",
        group: "appearance",
        label: sidebarCollapsed
          ? lang === "en"
            ? "Expand left sidebar"
            : "Mở rộng thanh menu"
          : lang === "en"
            ? "Collapse left sidebar"
            : "Thu gọn thanh menu",
        hint: "⌘B",
        icon: PanelLeft,
        run: onToggleSidebar,
      },
      {
        id: "toggle-theme",
        group: "appearance",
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
        id: "toggle-density",
        group: "appearance",
        label:
          prefs.density === "compact"
            ? lang === "en"
              ? "Switch to Comfortable density"
              : "Chuyển mật độ bảng Thoáng"
            : lang === "en"
              ? "Switch to Compact density"
              : "Chuyển mật độ bảng Gọn",
        icon: SlidersHorizontal,
        run: () =>
          updatePrefs({
            density: prefs.density === "compact" ? "comfortable" : "compact",
          }),
      },
      {
        id: "toggle-lang",
        group: "appearance",
        label:
          lang === "vi"
            ? "Switch language to English (EN)"
            : "Chuyển ngôn ngữ sang Tiếng Việt (VI)",
        icon: Languages,
        run: () => setLang(lang === "vi" ? "en" : "vi"),
      }
    );
    return items;
  }, [
    workspaceReady,
    t,
    lang,
    prefs.density,
    themeMode,
    sidebarCollapsed,
    onNavigate,
    onOpenSettings,
    onOpenOnboarding,
    onThemeChange,
    setLang,
    updatePrefs,
    onOpenShortcuts,
    onToggleSidebar,
  ]);

  // Live instant search across cached shop records (Products, Batches, Customers)
  const dataMatches = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || !workspaceReady) return [];
    const results: CommandItem[] = [];

    const cachedProducts = getCached<ProductWithVariants[]>("products") ?? [];
    for (const p of cachedProducts) {
      if (results.length >= 6) break;
      if (
        p.product.name.toLowerCase().includes(q) ||
        (p.product.category ?? "").toLowerCase().includes(q)
      ) {
        const stock = p.variants.reduce((s, v) => s + v.stock_qty, 0);
        results.push({
          id: `data-prod-${p.product.id}`,
          group: "data",
          label: p.product.name,
          meta: `${lang === "en" ? "Product" : "Sản phẩm"} · ${lang === "en" ? `Stock ${stock}` : `Tồn ${stock}`}`,
          icon: Tag,
          run: () => onNavigate("products", "catalog"),
        });
      }
    }

    const cachedBatches =
      getCached<{ batches: BatchSummary[] }>("batches")?.batches ?? [];
    for (const b of cachedBatches) {
      if (results.length >= 9) break;
      if (
        b.batch_code.toLowerCase().includes(q) ||
        (b.description ?? "").toLowerCase().includes(q)
      ) {
        results.push({
          id: `data-batch-${b.id}`,
          group: "data",
          label: b.batch_code,
          meta: `${b.platform.toUpperCase()} · ${b.order_count} ${lang === "en" ? "orders" : "đơn"}`,
          icon: Package,
          run: () => onNavigate("batches", "warehouse"),
        });
      }
    }

    const cachedCustomers = getCached<CustomerSummary[]>("customers") ?? [];
    for (const c of cachedCustomers) {
      if (results.length >= 12) break;
      if (
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q) ||
        (c.social_handle ?? "").toLowerCase().includes(q)
      ) {
        results.push({
          id: `data-cust-${c.id}`,
          group: "data",
          label: c.name,
          meta: c.phone || c.social_handle || (lang === "en" ? "Customer" : "Khách hàng"),
          icon: Users,
          run: () => onNavigate("customers", "catalog"),
        });
      }
    }

    return results;
  }, [query, workspaceReady, lang, onNavigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedCmds = q
      ? commands.filter((c) => c.label.toLowerCase().includes(q))
      : commands;
    return [...dataMatches, ...matchedCmds];
  }, [commands, dataMatches, query]);

  const grouped = useMemo(() => {
    const order: CommandGroup[] = ["data", "nav", "action", "workspace", "appearance"];
    const labels: Record<CommandGroup, string> = {
      data: lang === "en" ? "Shop records" : "Dữ liệu shop",
      nav: lang === "en" ? "Screens" : "Điều hướng",
      action: lang === "en" ? "Quick actions" : "Thao tác nhanh",
      workspace: lang === "en" ? "Workspaces" : "Chuyển phân hệ",
      appearance: lang === "en" ? "Appearance" : "Giao diện",
    };

    const sections: { group: CommandGroup; title: string; items: { item: CommandItem; flatIdx: number }[] }[] = [];
    let cursor = 0;
    for (const g of order) {
      const bucket = filtered.filter((it) => it.group === g);
      if (bucket.length === 0) continue;
      sections.push({
        group: g,
        title: labels[g],
        items: bucket.map((item) => ({ item, flatIdx: cursor++ })),
      });
    }
    return sections;
  }, [filtered, lang]);

  const flatOrdered = useMemo(
    () => grouped.flatMap((s) => s.items.map((x) => x.item)),
    [grouped]
  );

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
      setActiveIdx((i) => Math.min(flatOrdered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && flatOrdered[activeIdx]) {
      e.preventDefault();
      execute(flatOrdered[activeIdx]);
    }
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[13vh]"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="animate-modal-in w-full max-w-lg overflow-hidden rounded-2xl border border-border/90 bg-surface"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex h-12 items-center gap-2.5 border-b border-border px-4">
          <Search className="h-4 w-4 text-muted" strokeWidth={1.75} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === "en"
                ? "Search screens, products, batches, customers..."
                : "Tìm màn hình, sản phẩm, đợt nhập, khách hàng..."
            }
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted">
              {lang === "en" ? "No matching commands or records." : "Không có lệnh hoặc dữ liệu phù hợp."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {grouped.map((section) => (
                <div key={section.group}>
                  <p className="px-2.5 pb-1 text-[11px] font-medium text-muted">
                    {section.title}
                  </p>
                  <ul className="space-y-0.5">
                    {section.items.map(({ item, flatIdx }) => {
                      const Icon = item.icon;
                      const active = flatIdx === activeIdx;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onMouseEnter={() => setActiveIdx(flatIdx)}
                            onClick={() => execute(item)}
                            className={`flex h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-[13px] transition-colors ${
                              active
                                ? "bg-surface-subtle font-medium text-foreground"
                                : "text-subtle hover:bg-surface-hover hover:text-foreground"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <Icon
                                className={`h-4 w-4 shrink-0 ${
                                  active ? "text-accent" : "text-muted"
                                }`}
                                strokeWidth={1.75}
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.meta ? (
                              <span className="shrink-0 text-[11px] text-muted">
                                {item.meta}
                              </span>
                            ) : item.hint ? (
                              <kbd className="shrink-0 rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                                {item.hint}
                              </kbd>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-border bg-surface-subtle/50 px-4 py-2 text-[11px] text-muted">
          <span>
            {lang === "en"
              ? "↑↓ Navigate · ↵ Open · Esc Close"
              : "↑↓ Di chuyển · ↵ Chọn · Esc Đóng"}
          </span>
          <span className="font-mono text-[10.5px]">emxinh.house</span>
        </footer>
      </div>
    </div>,
    document.body
  );
}
