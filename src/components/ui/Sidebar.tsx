import { ReactNode, useEffect, useRef, useState } from "react";
import {
  Boxes,
  Calculator,
  Check,
  ChevronsUpDown,
  FileSpreadsheet,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShoppingBag,
  Tag,
  Wallet,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";

export type WorkspaceId = "warehouse" | "catalog" | "finance";

export type NavSection =
  | "batches"
  | "products"
  | "inventory"
  | "sales"
  | "imports"
  | "cashflow"
  | "calculator";

export const WORKSPACE_DEFAULT_SECTION: Record<WorkspaceId, NavSection> = {
  warehouse: "batches",
  catalog: "products",
  finance: "cashflow",
};

export const SIDEBAR_DEFAULT_WIDTH = 244;
export const SIDEBAR_MIN_WIDTH = 204;
export const SIDEBAR_MAX_WIDTH = 336;
const SIDEBAR_COLLAPSED_WIDTH = 60;
const SIDEBAR_COLLAPSE_SNAP = 148;

interface SidebarProps {
  workspace: WorkspaceId;
  onSelectWorkspace: (ws: WorkspaceId) => void;
  active: NavSection;
  onSelect: (section: NavSection) => void;
  workspaceConfigured: boolean;
  settingsOpen: boolean;
  onOpenSettings: () => void;
  onOpenPalette: () => void;
  collapsed: boolean;
  onToggleCollapse: (next?: boolean) => void;
  width: number;
  onWidthChange: (nextWidth: number) => void;
}

export function Sidebar({
  workspace,
  onSelectWorkspace,
  active,
  onSelect,
  workspaceConfigured,
  settingsOpen,
  onOpenSettings,
  onOpenPalette,
  collapsed,
  onToggleCollapse,
  width,
  onWidthChange,
}: SidebarProps) {
  const { t, lang } = useI18n();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    function onDocClick(e: MouseEvent) {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    }
    window.addEventListener("mousedown", onDocClick);
    return () => window.removeEventListener("mousedown", onDocClick);
  }, [switcherOpen]);

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function onMove(ev: PointerEvent) {
      const nextX = ev.clientX;
      if (nextX < SIDEBAR_COLLAPSE_SNAP) {
        onToggleCollapse(true);
      } else {
        onToggleCollapse(false);
        const clamped = Math.max(
          SIDEBAR_MIN_WIDTH,
          Math.min(SIDEBAR_MAX_WIDTH, Math.round(nextX))
        );
        onWidthChange(clamped);
      }
    }

    function onUp() {
      setDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function handleHandleDoubleClick() {
    if (collapsed) {
      onToggleCollapse(false);
    }
    onWidthChange(SIDEBAR_DEFAULT_WIDTH);
  }

  const workspaces: {
    id: WorkspaceId;
    title: string;
    subtitle: string;
    icon: typeof Boxes;
  }[] = [
    {
      id: "warehouse",
      title: lang === "en" ? "Warehouse & Stock" : "Xuất / Nhập / Tồn kho",
      subtitle:
        lang === "en"
          ? "Batches, stock, POS, Excel"
          : "Đợt nhập, tồn kho, bán lẻ, Excel",
      icon: Boxes,
    },
    {
      id: "catalog",
      title: lang === "en" ? "Products & SKUs" : "Quản lý sản phẩm",
      subtitle:
        lang === "en"
          ? "Catalog, variants & pricing"
          : "Danh mục mẫu, biến thể & giá bán",
      icon: Tag,
    },
    {
      id: "finance",
      title: lang === "en" ? "Cashflow" : "Quản lý thu chi",
      subtitle:
        lang === "en"
          ? "Income, expenses & formulas"
          : "Thu chi, dòng tiền & công thức",
      icon: Wallet,
    },
  ];

  const currentWs = workspaces.find((w) => w.id === workspace) ?? workspaces[0];
  const CurrentWsIcon = currentWs.icon;

  const navByWorkspace: Record<
    WorkspaceId,
    { id: NavSection; label: string; shortcut: string; icon: ReactNode }[]
  > = {
    warehouse: [
      {
        id: "batches",
        label: t.nav.batches,
        shortcut: "⌘1",
        icon: <Package className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "inventory",
        label: t.nav.inventory,
        shortcut: "⌘2",
        icon: <Boxes className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "sales",
        label: t.nav.sales,
        shortcut: "⌘3",
        icon: <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "imports",
        label: t.nav.imports,
        shortcut: "⌘4",
        icon: <FileSpreadsheet className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "calculator",
        label: lang === "en" ? "Calculator" : "Máy tính",
        shortcut: "⌘5",
        icon: <Calculator className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
    ],
    catalog: [
      {
        id: "products",
        label: t.nav.products,
        shortcut: "⌘1",
        icon: <Tag className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "calculator",
        label: lang === "en" ? "Pricing Calculator" : "Tính giá bán",
        shortcut: "⌘2",
        icon: <Calculator className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
    ],
    finance: [
      {
        id: "cashflow",
        label: lang === "en" ? "Cashflow Ledger" : "Sổ thu chi",
        shortcut: "⌘1",
        icon: <Wallet className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "sales",
        label: lang === "en" ? "Retail Sales" : "Doanh thu bán lẻ",
        shortcut: "⌘2",
        icon: <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
      {
        id: "calculator",
        label: lang === "en" ? "Calculator" : "Máy tính",
        shortcut: "⌘3",
        icon: <Calculator className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
      },
    ],
  };

  const navItems = navByWorkspace[workspace];
  const effectiveWidth = collapsed ? SIDEBAR_COLLAPSED_WIDTH : width;

  return (
    <aside
      style={{ width: `${effectiveWidth}px` }}
      className={`relative flex shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/70 py-3 select-none dark:border-zinc-800 dark:bg-zinc-950 ${
        collapsed ? "px-2" : "px-3"
      } ${dragging ? "" : "transition-[width] duration-150 ease-out"}`}
    >
      {/* Top Row: Plain Wordmark + Collapse Button */}
      <div
        className={`mb-3 flex h-8 items-center ${
          collapsed ? "justify-center" : "justify-between gap-2 pl-2 pr-0"
        }`}
      >
        {!collapsed && (
          <span className="truncate text-[13px] font-semibold tracking-[0.06em] text-zinc-950 dark:text-zinc-50">
            EMXINH.HOUSE
          </span>
        )}
        <button
          type="button"
          onClick={() => onToggleCollapse()}
          title={
            collapsed
              ? lang === "en"
                ? "Expand sidebar (⌘B)"
                : "Mở rộng menu (⌘B)"
              : lang === "en"
                ? "Collapse sidebar (⌘B)"
                : "Thu gọn menu (⌘B)"
          }
          aria-label={
            collapsed
              ? lang === "en"
                ? "Expand sidebar"
                : "Mở rộng menu"
              : lang === "en"
                ? "Collapse sidebar"
                : "Thu gọn menu"
          }
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {/* Quick Search */}
      {collapsed ? (
        <button
          type="button"
          onClick={onOpenPalette}
          title={lang === "en" ? "Search (⌘K)" : "Tìm nhanh (⌘K)"}
          aria-label={lang === "en" ? "Search" : "Tìm nhanh"}
          className="mx-auto mb-3 inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenPalette}
          className="mb-3 flex h-8 w-full items-center justify-between rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-500 shadow-2xs transition-colors hover:bg-zinc-100/70 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">
              {lang === "en" ? "Search..." : "Tìm nhanh..."}
            </span>
          </span>
          <kbd className="shrink-0 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
            ⌘K
          </kbd>
        </button>
      )}

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5" aria-label={t.nav.ariaLabel}>
        {navItems.map((item) => {
          const isActive = active === item.id;
          const disabled = !workspaceConfigured;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              disabled={disabled}
              title={collapsed ? `${item.label} (${item.shortcut})` : undefined}
              aria-label={item.label}
              className={`group flex h-9 w-full items-center rounded-md text-left text-[13px] transition-colors ${
                collapsed ? "justify-center px-0" : "justify-between px-2.5"
              } ${
                isActive
                  ? "bg-zinc-200/75 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50"
                  : "font-normal text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <span className={`flex min-w-0 items-center ${collapsed ? "" : "gap-2.5"}`}>
                <span className={isActive ? "text-accent" : "text-current opacity-80"}>
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && (
                <span className="shrink-0 font-mono text-[10px] text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100 dark:text-zinc-500">
                  {item.shortcut}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer: Transparent Workspace Switcher + Equal-Height Settings Button */}
      <div
        ref={switcherRef}
        className="relative mt-3 border-t border-zinc-200 pt-2.5 dark:border-zinc-800"
      >
        {switcherOpen && (
          <div
            className={`absolute z-40 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-800 dark:bg-zinc-950 ${
              collapsed
                ? "bottom-0 left-full ml-2 w-60"
                : "bottom-full left-0 right-0 mb-2"
            }`}
          >
            <div className="space-y-0.5">
              {workspaces.map((ws) => {
                const Icon = ws.icon;
                const selected = ws.id === workspace;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => {
                      onSelectWorkspace(ws.id);
                      setSwitcherOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left transition-colors ${
                      selected
                        ? "bg-zinc-100 text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50"
                        : "text-zinc-700 hover:bg-zinc-100/70 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          selected ? "text-accent" : "text-zinc-500 dark:text-zinc-400"
                        }`}
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{ws.title}</p>
                        <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {ws.subtitle}
                        </p>
                      </div>
                    </div>
                    {selected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-accent"
                        strokeWidth={2}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          className={
            collapsed
              ? "flex flex-col items-center gap-1"
              : "flex items-center gap-1"
          }
        >
          <button
            type="button"
            onClick={() => workspaceConfigured && setSwitcherOpen((v) => !v)}
            disabled={!workspaceConfigured}
            title={collapsed ? currentWs.title : undefined}
            aria-label={currentWs.title}
            className={
              collapsed
                ? "inline-flex h-9 w-9 items-center justify-center rounded-md text-zinc-700 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                : "flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 text-left text-zinc-900 transition-colors hover:bg-zinc-200/70 disabled:opacity-50 dark:text-zinc-100 dark:hover:bg-zinc-800"
            }
          >
            {collapsed ? (
              <CurrentWsIcon className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <>
                <span className="flex min-w-0 items-center gap-2">
                  <CurrentWsIcon
                    className="h-4 w-4 shrink-0 text-zinc-600 dark:text-zinc-400"
                    strokeWidth={1.75}
                  />
                  <span className="truncate text-[13px] font-medium">
                    {currentWs.title}
                  </span>
                </span>
                <ChevronsUpDown
                  className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                  strokeWidth={1.75}
                />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title={`${t.nav.settings} (⌘,)`}
            aria-label={t.nav.settings}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors ${
              settingsOpen
                ? "bg-zinc-200/80 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50"
                : "text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            }`}
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Drag-to-resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={lang === "en" ? "Resize sidebar" : "Kéo để đổi độ rộng menu"}
        title={
          lang === "en"
            ? "Drag to resize · Double-click to reset"
            : "Kéo để đổi độ rộng · Nhấp đúp để đặt lại"
        }
        onPointerDown={startResize}
        onDoubleClick={handleHandleDoubleClick}
        className="group absolute bottom-0 right-0 top-0 z-30 flex w-2 translate-x-1/2 cursor-col-resize items-center justify-center"
      >
        <span
          className={`h-full w-[2px] transition-colors ${
            dragging
              ? "bg-zinc-400 dark:bg-zinc-500"
              : "bg-transparent group-hover:bg-zinc-300 dark:group-hover:bg-zinc-700"
          }`}
        />
      </div>
    </aside>
  );
}
