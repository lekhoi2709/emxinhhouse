import { SettingsView } from "@/features/settings/SettingsView";

export default function App() {
  return (
    <main className="min-h-screen bg-neutral-50 text-neutral-900">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Em Xinh House</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Quản lý kho hàng local — Giai đoạn 1: Dữ liệu &amp; SQLite Infrastructure
          </p>
        </header>
        <SettingsView />
      </div>
    </main>
  );
}
