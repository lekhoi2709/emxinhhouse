import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Database,
  FolderOpen,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { Lang, useI18n } from "@/lib/i18n";
import { AccentTheme, DensityMode, usePreferences } from "@/lib/preferences";
import { ThemeMode, useTheme } from "@/lib/theme";
import {
  BackupInfo,
  WorkspaceStatus,
  createBackup,
  formatError,
  getWorkspaceStatus,
  listBackups,
  restoreBackup,
  setDataRoot,
} from "./api";

type SettingsTab = "appearance" | "defaults" | "storage";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUnixTime(secs: number, lang: "vi" | "en"): string {
  if (!secs) return "—";
  return new Date(secs * 1000).toLocaleString(lang === "en" ? "en-US" : "vi-VN");
}

function ThemePreview({ mode }: { mode: ThemeMode }) {
  if (mode === "light") {
    return (
      <div className="mb-2 flex h-12 w-full overflow-hidden rounded-md border border-zinc-200 bg-white">
        <div className="flex w-5 flex-col gap-1 border-r border-zinc-200 bg-zinc-50 p-1">
          <div className="h-1 w-full rounded-full bg-zinc-300" />
          <div className="h-1 w-2/3 rounded-full bg-zinc-200" />
          <div className="h-1 w-2/3 rounded-full bg-zinc-200" />
        </div>
        <div className="flex flex-1 flex-col justify-center gap-1.5 px-2">
          <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
          <div className="h-1.5 w-14 rounded-full bg-zinc-200" />
        </div>
      </div>
    );
  }

  if (mode === "dark") {
    return (
      <div className="mb-2 flex h-12 w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
        <div className="flex w-5 flex-col gap-1 border-r border-zinc-800 bg-zinc-900 p-1">
          <div className="h-1 w-full rounded-full bg-zinc-600" />
          <div className="h-1 w-2/3 rounded-full bg-zinc-700" />
          <div className="h-1 w-2/3 rounded-full bg-zinc-700" />
        </div>
        <div className="flex flex-1 flex-col justify-center gap-1.5 px-2">
          <div className="h-1.5 w-10 rounded-full bg-zinc-600" />
          <div className="h-1.5 w-14 rounded-full bg-zinc-800" />
        </div>
      </div>
    );
  }

  // Split 50/50 Light | Dark preview for System mode
  return (
    <div className="mb-2 flex h-12 w-full overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700">
      <div className="flex w-1/2 flex-col justify-center gap-1.5 border-r border-zinc-300 bg-white px-2 dark:border-zinc-700">
        <div className="h-1.5 w-7 rounded-full bg-zinc-300" />
        <div className="h-1.5 w-9 rounded-full bg-zinc-200" />
      </div>
      <div className="flex w-1/2 flex-col justify-center gap-1.5 bg-zinc-950 px-2">
        <div className="h-1.5 w-7 rounded-full bg-zinc-600" />
        <div className="h-1.5 w-9 rounded-full bg-zinc-800" />
      </div>
    </div>
  );
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceConfigured: boolean;
  onWorkspaceReady: () => void;
  onOpenShortcuts: () => void;
}

export function SettingsModal({
  open,
  onClose,
  workspaceConfigured,
  onWorkspaceReady,
  onOpenShortcuts,
}: SettingsModalProps) {
  const { t, lang, setLang } = useI18n();
  const { mode, setMode } = useTheme();
  const { prefs, updatePrefs, resetPrefs } = usePreferences();

  const [tab, setTab] = useState<SettingsTab>(
    workspaceConfigured ? "appearance" : "storage"
  );
  const [status, setStatus] = useState<WorkspaceStatus | null>(null);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [dataRootInput, setDataRootInput] = useState("");
  const [sizesDraft, setSizesDraft] = useState(prefs.presetSizes.join(", "));
  const [colorsDraft, setColorsDraft] = useState(prefs.presetColors.join(", "));
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSizesDraft(prefs.presetSizes.join(", "));
    setColorsDraft(prefs.presetColors.join(", "));
  }, [prefs.presetSizes, prefs.presetColors]);

  useEffect(() => {
    if (!open) return;
    if (!workspaceConfigured) {
      setTab("storage");
    }
    setMessage(null);
    setError(null);
    setConfirmRestore(null);
    void refreshStorage();
  }, [open, workspaceConfigured]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && workspaceConfigured) {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, workspaceConfigured, onClose]);

  async function refreshStorage() {
    setLoading(true);
    setError(null);
    try {
      const ws = await getWorkspaceStatus();
      setStatus(ws);
      setDataRootInput(ws.layout?.root ?? ws.suggested_data_root);
      if (ws.configured) {
        const items = await listBackups();
        setBackups(items);
      } else {
        setBackups([]);
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveDataRoot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const ws = await setDataRoot(dataRootInput);
      setStatus(ws);
      setMessage(t.settings.initSuccess);
      setBackups(await listBackups());
      if (ws.configured) {
        onWorkspaceReady();
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBackup() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const info = await createBackup("manual");
      setMessage(t.settings.backupCreated(info.filename));
      await refreshStorage();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreBackup(filename: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    setConfirmRestore(null);
    try {
      const ws = await restoreBackup(filename);
      setStatus(ws);
      setMessage(t.settings.restored(filename));
      setBackups(await listBackups());
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  function commitPresets() {
    const sizes = sizesDraft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const colors = colorsDraft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    updatePrefs({
      ...(sizes.length > 0 ? { presetSizes: sizes } : {}),
      ...(colors.length > 0 ? { presetColors: colors } : {}),
    });
  }

  if (!open) return null;

  const tabs: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
    {
      id: "appearance",
      label: lang === "en" ? "Appearance" : "Giao diện",
      icon: Palette,
    },
    {
      id: "defaults",
      label: lang === "en" ? "Defaults" : "Mặc định",
      icon: SlidersHorizontal,
    },
    {
      id: "storage",
      label: lang === "en" ? "Storage" : "Dữ liệu & Sao lưu",
      icon: Database,
    },
  ];

  const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "light", label: t.theme.light, icon: Sun },
    { value: "dark", label: t.theme.dark, icon: Moon },
    { value: "system", label: t.theme.system, icon: Monitor },
  ];

  const accents: { id: AccentTheme; label: string; swatch: string }[] = [
    { id: "rose", label: lang === "en" ? "Rose" : "Hồng", swatch: "#9f3b49" },
    { id: "wine", label: lang === "en" ? "Burgundy" : "Đỏ rượu", swatch: "#7f2940" },
    { id: "sage", label: lang === "en" ? "Sage" : "Xanh dịu", swatch: "#3d6b56" },
    { id: "slate", label: lang === "en" ? "Monochrome" : "Đen trắng", swatch: "#18181b" },
  ];

  const densities: { id: DensityMode; label: string }[] = [
    { id: "comfortable", label: lang === "en" ? "Comfortable" : "Thoáng" },
    { id: "compact", label: lang === "en" ? "Compact" : "Gọn" },
  ];

  const languages: { value: Lang; label: string }[] = [
    { value: "vi", label: "Tiếng Việt" },
    { value: "en", label: "English" },
  ];

  const activeTabMeta = tabs.find((x) => x.id === tab) ?? tabs[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={() => workspaceConfigured && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={t.nav.settings}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex h-[min(620px,86vh)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl sm:flex-row dark:border-zinc-800 dark:bg-zinc-950"
      >
        {/* Left Navigation Rail */}
        <aside className="flex shrink-0 flex-row items-center justify-between gap-1 border-b border-zinc-200 bg-zinc-50/70 px-3 py-2.5 sm:w-48 sm:flex-col sm:items-stretch sm:justify-start sm:border-b-0 sm:border-r sm:py-4 dark:border-zinc-800 dark:bg-zinc-900/40">
          <div className="hidden px-2 pb-3 sm:block">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              {t.nav.settings}
            </h2>
          </div>

          <nav className="flex flex-1 gap-1 sm:flex-col">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex h-9 items-center gap-2 rounded-md px-2.5 text-left text-[13px] transition-colors ${
                    active
                      ? "bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50"
                      : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden border-t border-zinc-200 pt-2.5 sm:block dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="flex h-8 w-full items-center justify-between rounded-md px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <span className="inline-flex items-center gap-2">
                <Keyboard className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{lang === "en" ? "Shortcuts" : "Phím tắt"}</span>
              </span>
              <kbd className="font-mono text-[10px] text-zinc-400">?</kbd>
            </button>
          </div>
        </aside>

        {/* Right Pane */}
        <div className="flex min-h-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200 px-6 dark:border-zinc-800">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              {!workspaceConfigured && tab === "storage"
                ? t.settings.firstTimeTitle
                : activeTabMeta.label}
            </h3>
            {workspaceConfigured && (
              <button
                type="button"
                onClick={onClose}
                aria-label={lang === "en" ? "Close settings" : "Đóng cài đặt"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </header>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {tab === "appearance" && (
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                {/* Theme */}
                <div className="pb-5">
                  <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                    {lang === "en" ? "Theme" : "Chế độ hiển thị"}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {lang === "en"
                      ? "Choose light, dark, or match your system."
                      : "Chọn nền sáng, nền tối hoặc theo cài đặt máy."}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2.5">
                    {themeOptions.map((opt) => {
                      const Icon = opt.icon;
                      const selected = mode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setMode(opt.value)}
                          className={`rounded-lg border p-2 text-left transition-colors ${
                            selected
                              ? "border-zinc-900 bg-zinc-50 dark:border-zinc-200 dark:bg-zinc-900"
                              : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700"
                          }`}
                        >
                          <ThemePreview mode={opt.value} />
                          <div className="flex items-center justify-between text-xs font-medium text-zinc-900 dark:text-zinc-100">
                            <span className="inline-flex items-center gap-1.5">
                              <Icon className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={1.75} />
                              {opt.label}
                            </span>
                            {selected && (
                              <Check className="h-3.5 w-3.5 text-zinc-900 dark:text-zinc-100" strokeWidth={2} />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent */}
                <div className="py-5">
                  <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                    {lang === "en" ? "Accent" : "Màu nhấn"}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {accents.map((a) => {
                      const active = prefs.accent === a.id;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => updatePrefs({ accent: a.id })}
                          className={`flex h-9 items-center justify-between rounded-md border px-2.5 text-xs font-medium transition-colors ${
                            active
                              ? "border-zinc-900 bg-zinc-50 text-zinc-950 dark:border-zinc-200 dark:bg-zinc-900 dark:text-zinc-50"
                              : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
                              style={{ backgroundColor: a.swatch }}
                            />
                            <span className="truncate">{a.label}</span>
                          </span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Language */}
                <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                      {lang === "en" ? "Language" : "Ngôn ngữ"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {lang === "en" ? "Applies immediately." : "Đổi trực tiếp không cần khởi động lại."}
                    </p>
                  </div>
                  <div className="inline-flex h-9 items-center rounded-md border border-zinc-200 bg-zinc-100/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                    {languages.map((opt) => {
                      const active = lang === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLang(opt.value)}
                          className={`inline-flex h-full items-center rounded-[5px] px-3 text-xs font-medium transition-colors ${
                            active
                              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Table Density */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                  <div>
                    <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                      {lang === "en" ? "Table density" : "Mật độ bảng"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {lang === "en"
                        ? "Compact fits more rows on screen."
                        : "Chế độ gọn hiển thị nhiều dòng hơn trên một màn hình."}
                    </p>
                  </div>
                  <div className="inline-flex h-9 items-center rounded-md border border-zinc-200 bg-zinc-100/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                    {densities.map((d) => {
                      const active = prefs.density === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => updatePrefs({ density: d.id })}
                          className={`inline-flex h-full items-center rounded-[5px] px-3 text-xs font-medium transition-colors ${
                            active
                              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === "defaults" && (
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                  <div className="max-w-sm">
                    <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                      {lang === "en" ? "FX conversion fee" : "Phí chuyển đổi ngoại tệ"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {lang === "en"
                        ? "Suggested rate on new purchase orders."
                        : "Tỷ lệ gợi ý khi tạo đơn nhập hàng mới."}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={20}
                      value={prefs.defaultFxFeePercent}
                      onChange={(e) =>
                        updatePrefs({
                          defaultFxFeePercent: Math.max(
                            0,
                            Number.parseFloat(e.target.value) || 0
                          ),
                        })
                      }
                      className="h-9 w-24 rounded-md border border-zinc-200 bg-white px-3 text-right text-sm tabular-nums text-zinc-950 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600"
                    />
                    <span className="text-xs text-zinc-500">%</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="max-w-sm">
                    <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                      {lang === "en" ? "Low-stock alert" : "Cảnh báo sắp hết hàng"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {lang === "en"
                        ? "Flag SKUs at or below this quantity."
                        : "Đánh dấu biến thể có số lượng tồn nhỏ hơn hoặc bằng mức này."}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={prefs.lowStockThreshold}
                      onChange={(e) =>
                        updatePrefs({
                          lowStockThreshold: Math.max(
                            1,
                            Number.parseInt(e.target.value, 10) || 1
                          ),
                        })
                      }
                      className="h-9 w-24 rounded-md border border-zinc-200 bg-white px-3 text-right text-sm tabular-nums text-zinc-950 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600"
                    />
                    <span className="text-xs text-zinc-500">
                      {lang === "en" ? "pcs" : "cái"}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 py-4">
                  <div>
                    <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                      {lang === "en" ? "Quick-pick sizes & colors" : "Size & Màu chọn nhanh"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {lang === "en"
                        ? "Comma-separated values for bulk SKU entry."
                        : "Cách nhau bằng dấu phẩy, dùng cho bảng nhập nhanh nhiều SKU."}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-zinc-600 dark:text-zinc-400">
                        {lang === "en" ? "Sizes" : "Size"}
                      </span>
                      <input
                        value={sizesDraft}
                        onChange={(e) => setSizesDraft(e.target.value)}
                        onBlur={commitPresets}
                        className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-950 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-zinc-600 dark:text-zinc-400">
                        {lang === "en" ? "Colors" : "Màu"}
                      </span>
                      <input
                        value={colorsDraft}
                        onChange={(e) => setColorsDraft(e.target.value)}
                        onBlur={commitPresets}
                        className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-950 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {lang === "en"
                      ? "Reset appearance and defaults."
                      : "Khôi phục lại cài đặt ban đầu."}
                  </p>
                  <button
                    type="button"
                    onClick={resetPrefs}
                    className="inline-flex h-8 items-center rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  >
                    {lang === "en" ? "Reset defaults" : "Đặt lại mặc định"}
                  </button>
                </div>
              </div>
            )}

            {tab === "storage" && (
              <div className="space-y-5">
                {loading && !status ? (
                  <p className="py-6 text-xs text-zinc-500 dark:text-zinc-400">
                    {t.settings.loading}
                  </p>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      <div>
                        <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                          {status?.configured
                            ? t.settings.folderTitle
                            : t.settings.firstTimeTitle}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {t.settings.folderDesc}
                        </p>
                      </div>

                      <form
                        onSubmit={handleSaveDataRoot}
                        className="flex flex-col gap-2 sm:flex-row"
                      >
                        <input
                          type="text"
                          value={dataRootInput}
                          onChange={(e) => setDataRootInput(e.target.value)}
                          placeholder="~/EmXinhHouse"
                          className="h-9 flex-1 rounded-md border border-zinc-200 bg-white px-3 font-mono text-xs text-zinc-950 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="btn-accent inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
                        >
                          <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {status?.configured
                            ? t.settings.changeFolder
                            : t.settings.initAndUse}
                        </button>
                      </form>

                      {message && (
                        <p className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          <span>{message}</span>
                        </p>
                      )}
                      {error && (
                        <p className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          <span>{error}</span>
                        </p>
                      )}
                    </div>

                    {status?.configured && status.layout && (
                      <>
                        <div className="border-t border-zinc-200/80 pt-5 dark:border-zinc-800/80">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                              {t.settings.dbStatusTitle}
                            </p>
                            <button
                              type="button"
                              onClick={handleCreateBackup}
                              disabled={busy}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-900"
                            >
                              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                              {t.settings.backupNow}
                            </button>
                          </div>

                          <dl className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-4 py-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
                            <div>
                              <dt className="text-zinc-500 dark:text-zinc-400">
                                {t.settings.dbSize}
                              </dt>
                              <dd className="mt-0.5 font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                                {formatBytes(status.db_size_bytes)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-zinc-500 dark:text-zinc-400">
                                {t.settings.tableCount}
                              </dt>
                              <dd className="mt-0.5 font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                                {status.table_count}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-zinc-500 dark:text-zinc-400">
                                {t.settings.backupCount}
                              </dt>
                              <dd className="mt-0.5 font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                                {status.backup_count}
                              </dd>
                            </div>
                          </dl>

                          <div className="mt-2.5 space-y-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            <p className="truncate">DB: {status.layout.db_path}</p>
                            <p className="truncate">Backups: {status.layout.backups_dir}</p>
                            <p className="truncate">Exports: {status.layout.exports_dir}</p>
                          </div>
                        </div>

                        <div className="border-t border-zinc-200/80 pt-5 dark:border-zinc-800/80">
                          <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-50">
                            {t.settings.backupListTitle}
                          </p>

                          {backups.length === 0 ? (
                            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                              {t.settings.noBackups}
                            </p>
                          ) : (
                            <ul className="mt-2 divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                              {backups.map((b) => {
                                const awaitingConfirm = confirmRestore === b.filename;
                                return (
                                  <li
                                    key={b.filename}
                                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-mono text-[11.5px] text-zinc-900 dark:text-zinc-100">
                                        {b.filename}
                                      </p>
                                      <p className="mt-0.5 text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                                        {formatUnixTime(b.created_unix_secs, lang)} ·{" "}
                                        {formatBytes(b.size_bytes)}
                                      </p>
                                    </div>
                                    {awaitingConfirm ? (
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setConfirmRestore(null)}
                                          className="inline-flex h-7 items-center rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
                                        >
                                          {lang === "en" ? "Cancel" : "Huỷ"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleRestoreBackup(b.filename)}
                                          disabled={busy}
                                          className="inline-flex h-7 items-center rounded-md border border-transparent bg-rose-600 px-2.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                                        >
                                          {lang === "en" ? "Restore" : "Xác nhận"}
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRestore(b.filename)}
                                        disabled={busy}
                                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                      >
                                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                                        {t.settings.restore}
                                      </button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
