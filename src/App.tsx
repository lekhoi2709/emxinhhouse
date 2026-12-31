import { useEffect, useState } from "react";
import { NavSection, Sidebar } from "@/components/ui/Sidebar";
import { BatchesView } from "@/features/batches/BatchesView";
import { ImportsView } from "@/features/imports/ImportsView";
import { InventoryView } from "@/features/inventory/InventoryView";
import { ProductsView } from "@/features/products/ProductsView";
import { SalesView } from "@/features/sales/SalesView";
import { SettingsView } from "@/features/settings/SettingsView";
import { getWorkspaceStatus } from "@/features/settings/api";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

export default function App() {
  const { mode, setMode } = useTheme();
  const { t } = useI18n();
  const [section, setSection] = useState<NavSection>("batches");
  const [workspaceReady, setWorkspaceReady] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(true);

  async function checkWorkspace() {
    try {
      const ws = await getWorkspaceStatus();
      setWorkspaceReady(ws.configured);
      if (!ws.configured) {
        setSection("settings");
      }
    } catch {
      setWorkspaceReady(false);
      setSection("settings");
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    void checkWorkspace();
  }, []);

  useEffect(() => {
    const sections: NavSection[] = [
      "batches",
      "products",
      "inventory",
      "sales",
      "imports",
      "settings",
    ];
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const idx = Number.parseInt(e.key, 10) - 1;
      if (idx < 0 || idx >= sections.length) return;
      const target = sections[idx];
      if (!workspaceReady && target !== "settings") return;
      e.preventDefault();
      setSection(target);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [workspaceReady]);

  function renderContent() {
    if (checking) {
      return (
        <div className="py-12 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.app.loadingWorkspace}
        </div>
      );
    }

    switch (section) {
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
      case "settings":
        return (
          <div className="max-w-3xl space-y-4">
            <header className="mb-2">
              <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.settings.pageTitle}
              </h2>
              <p className="mt-1 text-sm text-[#6f6861] dark:text-[#9c948b]">
                {t.settings.pageSubtitle}
              </p>
            </header>
            <SettingsView onWorkspaceReady={() => setWorkspaceReady(true)} />
          </div>
        );
    }
  }

  return (
    <div className="flex min-h-screen bg-[#faf9f7] text-[#1f1d1b] dark:bg-[#121110] dark:text-[#f5f2ee]">
      <Sidebar
        active={section}
        onSelect={setSection}
        workspaceConfigured={workspaceReady}
        themeMode={mode}
        onThemeChange={setMode}
      />
      <main className="flex-1 overflow-x-hidden px-7 py-6">{renderContent()}</main>
    </div>
  );
}
