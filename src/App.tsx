import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SettingsView } from "@/features/settings/SettingsView";
import { useTheme } from "@/lib/theme";

export default function App() {
  const { mode, setMode } = useTheme();

  return (
    <main className="min-h-screen bg-neutral-50 text-neutral-900 transition-colors dark:bg-neutral-950 dark:text-neutral-100">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Em Xinh House</h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Quản lý kho hàng local — Giai đoạn 1: Dữ liệu &amp; SQLite Infrastructure
            </p>
          </div>
          <ThemeToggle mode={mode} onChange={setMode} />
        </header>
        <SettingsView />
      </div>
    </main>
  );
}
