import { useEffect, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { NavSection, Sidebar } from "@/components/ui/Sidebar";
import { BatchesView } from "@/features/batches/BatchesView";
import { InventoryView } from "@/features/inventory/InventoryView";
import { ProductsView } from "@/features/products/ProductsView";
import { SalesView } from "@/features/sales/SalesView";
import { SettingsView } from "@/features/settings/SettingsView";
import { getWorkspaceStatus } from "@/features/settings/api";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

function PlannedFeatureView({
  icon: Icon,
  title,
  stage,
  description,
}: {
  icon: typeof FileSpreadsheet;
  title: string;
  stage: string;
  description: string;
}) {
  const { t } = useI18n();
  return (
    <div className="max-w-xl rounded-xl border border-[#e7e2dc] bg-white p-6 dark:border-[#2b2825] dark:bg-[#1a1917]">
      <div className="flex items-center gap-2.5">
        <Icon className="h-5 w-5 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
        <h2 className="text-lg font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
          {title}
        </h2>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-[#5e5750] dark:text-[#a8a097]">
        {description}
      </p>
      <p className="mt-3 text-xs text-[#8c847b] dark:text-[#7c756c]">
        {t.app.plannedStage(stage)}
      </p>
    </div>
  );
}

export default function App() {
  const { mode, setMode } = useTheme();
  const { t, lang } = useI18n();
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

  function renderContent() {
    if (checking) {
      return (
        <div className="py-12 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.app.loadingWorkspace}
        </div>
      );
    }

    const stageLabel = (n: number) => (lang === "en" ? `Stage ${n}` : `Giai đoạn ${n}`);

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
        return (
          <PlannedFeatureView
            icon={FileSpreadsheet}
            title={t.planned.importsTitle}
            stage={stageLabel(4)}
            description={t.planned.importsDesc}
          />
        );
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
