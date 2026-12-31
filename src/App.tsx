import { useEffect, useState } from "react";
import { CommandPalette } from "@/components/ui/CommandPalette";
import {
  CoachMarks,
  ONBOARDING_STORAGE_KEY,
} from "@/components/ui/CoachMarks";
import { ShortcutsModal } from "@/components/ui/ShortcutsModal";
import {
  NavSection,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  Sidebar,
  WORKSPACE_DEFAULT_SECTION,
  WorkspaceId,
} from "@/components/ui/Sidebar";
import { BatchesView } from "@/features/batches/BatchesView";
import { CalculatorView } from "@/features/calculator/CalculatorView";
import { CashflowView } from "@/features/cashflow/CashflowView";
import { CustomersView } from "@/features/customers/CustomersView";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { ImportsView } from "@/features/imports/ImportsView";
import { InventoryView } from "@/features/inventory/InventoryView";
import { ProductsView } from "@/features/products/ProductsView";
import { PromotionsView } from "@/features/promotions/PromotionsView";
import { SalesView } from "@/features/sales/SalesView";
import { SettingsModal } from "@/features/settings/SettingsModal";
import { getWorkspaceStatus } from "@/features/settings/api";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

const WORKSPACE_STORAGE_KEY = "emxinhhouse-active-workspace";
const SIDEBAR_COLLAPSED_KEY = "emxinhhouse-sidebar-collapsed";
const SIDEBAR_WIDTH_KEY = "emxinhhouse-sidebar-width";

function loadWorkspaceId(): WorkspaceId {
  if (typeof window === "undefined") return "warehouse";
  const v = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
  if (v === "warehouse" || v === "catalog" || v === "finance") return v;
  return "warehouse";
}

function loadSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
}

function loadSidebarWidth(): number {
  if (typeof window === "undefined") return SIDEBAR_DEFAULT_WIDTH;
  const parsed = Number.parseInt(
    window.localStorage.getItem(SIDEBAR_WIDTH_KEY) ?? "",
    10
  );
  if (!Number.isFinite(parsed)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, parsed));
}

const WORKSPACE_SECTIONS: Record<WorkspaceId, NavSection[]> = {
  warehouse: ["dashboard", "batches", "inventory", "sales", "imports", "calculator"],
  catalog: ["products", "promotions", "customers", "calculator"],
  finance: ["dashboard", "cashflow", "sales", "customers", "promotions", "calculator"],
};

export default function App() {
  const { mode, setMode } = useTheme();
  const { t } = useI18n();
  const [workspace, setWorkspace] = useState<WorkspaceId>(loadWorkspaceId);
  const [section, setSection] = useState<NavSection>(
    WORKSPACE_DEFAULT_SECTION[loadWorkspaceId()]
  );
  const [workspaceReady, setWorkspaceReady] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(true);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(false);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    loadSidebarCollapsed
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(loadSidebarWidth);

  function handleToggleSidebar(next?: boolean) {
    setSidebarCollapsed((prev) => {
      const value = typeof next === "boolean" ? next : !prev;
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(value));
      return value;
    });
  }

  function handleSidebarWidthChange(nextWidth: number) {
    setSidebarWidth(nextWidth);
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(nextWidth));
  }

  function handleSelectWorkspace(nextWs: WorkspaceId) {
    setWorkspace(nextWs);
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, nextWs);
    setSection(WORKSPACE_DEFAULT_SECTION[nextWs]);
  }

  function handleNavigate(nextSection: NavSection, nextWs?: WorkspaceId) {
    if (nextWs) {
      setWorkspace(nextWs);
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, nextWs);
    }
    setSection(nextSection);
  }

  async function checkWorkspace() {
    try {
      const ws = await getWorkspaceStatus();
      setWorkspaceReady(ws.configured);
      if (!ws.configured) {
        setSettingsOpen(true);
      } else if (window.localStorage.getItem(ONBOARDING_STORAGE_KEY) !== "1") {
        setOnboardingOpen(true);
      }
    } catch {
      setWorkspaceReady(false);
      setSettingsOpen(true);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    void checkWorkspace();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShortcutsOpen(false);
        setSettingsOpen(false);
        setPaletteOpen((v) => !v);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setSettingsOpen((v) => (workspaceReady ? !v : true));
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        handleToggleSidebar();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setPaletteOpen(false);
        setSettingsOpen(false);
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.key === "Escape") {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (settingsOpen && workspaceReady) {
          setSettingsOpen(false);
          return;
        }
      }

      if (settingsOpen) return;

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        const idx = Number.parseInt(e.key, 10) - 1;
        const activeList = WORKSPACE_SECTIONS[workspace];
        if (idx >= 0 && idx < activeList.length && workspaceReady) {
          e.preventDefault();
          setSection(activeList[idx]);
          return;
        }
      }

      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("emxinh:new"));
      } else if (e.key === "/") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("emxinh:search"));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [workspace, workspaceReady, paletteOpen, shortcutsOpen, settingsOpen]);

  function renderContent() {
    if (checking) {
      return (
        <div className="py-12 text-sm text-muted">
          {t.app.loadingWorkspace}
        </div>
      );
    }

    if (!workspaceReady) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
          <p className="text-sm font-medium text-foreground">
            {t.settings.firstTimeTitle}
          </p>
          <p className="mt-1 max-w-md text-xs text-muted">
            {t.settings.folderDesc}
          </p>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="btn-accent mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            {t.settings.initAndUse}
          </button>
        </div>
      );
    }

    switch (section) {
      case "dashboard":
        return <DashboardView onNavigate={handleNavigate} />;
      case "batches":
        return <BatchesView />;
      case "products":
        return <ProductsView />;
      case "inventory":
        return <InventoryView />;
      case "sales":
        return <SalesView />;
      case "imports":
        return <ImportsView />;
      case "cashflow":
        return <CashflowView />;
      case "calculator":
        return <CalculatorView />;
      case "customers":
        return <CustomersView />;
      case "promotions":
        return <PromotionsView />;
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar
        workspace={workspace}
        onSelectWorkspace={handleSelectWorkspace}
        active={section}
        onSelect={setSection}
        workspaceConfigured={workspaceReady}
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenPalette={() => setPaletteOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        width={sidebarWidth}
        onWidthChange={handleSidebarWidthChange}
      />
      <main
        data-tour="main-workspace"
        className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-7 py-6"
      >
        {renderContent()}
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        workspaceConfigured={workspaceReady}
        onWorkspaceReady={() => {
          setWorkspaceReady(true);
          setSettingsOpen(false);
          if (window.localStorage.getItem(ONBOARDING_STORAGE_KEY) !== "1") {
            setOnboardingOpen(true);
          }
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />

      <CoachMarks
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        workspaceReady={workspaceReady}
        onNavigate={handleNavigate}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        themeMode={mode}
        onThemeChange={setMode}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={() => handleToggleSidebar()}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
