import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowUpCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  Download,
  FolderOpen,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { Lang, useI18n } from "@/lib/i18n";
import {
  AccentTheme,
  CalendarEventStyle,
  CustomPaletteOverrides,
  DensityMode,
  SurfaceThemePreset,
  usePreferences,
} from "@/lib/preferences";
import { ThemeMode, useTheme } from "@/lib/theme";
import { clearImageDataUrlCache } from "@/features/attachments/api";
import { clearViewCache } from "@/lib/viewCache";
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
import {
  UpdateCheckResult,
  UpdateProgressEvent,
  checkForUpdate,
  getAppVersion,
  installPendingUpdate,
  listenUpdateProgress,
} from "./updaterApi";

type SettingsTab = "appearance" | "defaults" | "storage" | "updates";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUnixTime(secs: number, lang: "vi" | "en"): string {
  if (!secs) return "—";
  return new Date(secs * 1000).toLocaleString(lang === "en" ? "en-US" : "vi-VN");
}

function parseReleaseLines(raw: string): { kind: "heading" | "bullet" | "text"; text: string }[] {
  const lines: { kind: "heading" | "bullet" | "text"; text: string }[] = [];
  let inCode = false;
  for (const rawLine of raw.split("\n")) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !trimmed) continue;
    const clean = trimmed
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    if (/^#{1,4}\s+/.test(clean)) {
      lines.push({ kind: "heading", text: clean.replace(/^#{1,4}\s+/, "") });
    } else if (/^[-*]\s+/.test(clean)) {
      lines.push({ kind: "bullet", text: clean.replace(/^[-*]\s+/, "") });
    } else {
      lines.push({ kind: "text", text: clean });
    }
  }
  return lines.slice(0, 24);
}

function ThemePreview({ mode }: { mode: ThemeMode }) {
  if (mode === "light") {
    return (
      <div className="mb-2 flex h-12 w-full overflow-hidden rounded-lg border border-[#ebe0dd] bg-[#fbf7f6]">
        <div className="flex w-5 flex-col gap-1 border-r border-[#ebe0dd] bg-[#f6efed] p-1">
          <div className="h-1 w-full rounded-full bg-[#c9b4b8]" />
          <div className="h-1 w-2/3 rounded-full bg-[#dfd1d3]" />
          <div className="h-1 w-2/3 rounded-full bg-[#dfd1d3]" />
        </div>
        <div className="flex flex-1 flex-col justify-center gap-1.5 px-2">
          <div className="h-1.5 w-10 rounded-full bg-[#964050]/55" />
          <div className="h-1.5 w-14 rounded-full bg-[#dfd1d3]" />
        </div>
      </div>
    );
  }

  if (mode === "dark") {
    return (
      <div className="mb-2 flex h-12 w-full overflow-hidden rounded-lg border border-[#2f262c] bg-[#141013]">
        <div className="flex w-5 flex-col gap-1 border-r border-[#2f262c] bg-[#110d10] p-1">
          <div className="h-1 w-full rounded-full bg-[#6d5962]" />
          <div className="h-1 w-2/3 rounded-full bg-[#3f3239]" />
          <div className="h-1 w-2/3 rounded-full bg-[#3f3239]" />
        </div>
        <div className="flex flex-1 flex-col justify-center gap-1.5 px-2">
          <div className="h-1.5 w-10 rounded-full bg-[#d47385]/70" />
          <div className="h-1.5 w-14 rounded-full bg-[#3f3239]" />
        </div>
      </div>
    );
  }

  // Split 50/50 Light | Dark preview for System mode
  return (
    <div className="mb-2 flex h-12 w-full overflow-hidden rounded-lg border border-[#dccbc7] dark:border-[#3d3239]">
      <div className="flex w-1/2 flex-col justify-center gap-1.5 border-r border-[#dccbc7] bg-[#fbf7f6] px-2 dark:border-[#3d3239]">
        <div className="h-1.5 w-7 rounded-full bg-[#964050]/55" />
        <div className="h-1.5 w-9 rounded-full bg-[#dfd1d3]" />
      </div>
      <div className="flex w-1/2 flex-col justify-center gap-1.5 bg-[#141013] px-2">
        <div className="h-1.5 w-7 rounded-full bg-[#d47385]/70" />
        <div className="h-1.5 w-9 rounded-full bg-[#3f3239]" />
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
  onOpenOnboarding: () => void;
}

export function SettingsModal({
  open,
  onClose,
  workspaceConfigured,
  onWorkspaceReady,
  onOpenShortcuts,
  onOpenOnboarding,
}: SettingsModalProps) {
  const { t, lang, setLang } = useI18n();
  const { mode, setMode, isDark } = useTheme();
  const {
    prefs,
    updatePrefs,
    updateCustomColor,
    resetCustomColors,
    resetPrefs,
  } = usePreferences();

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
  const [customColorsExpanded, setCustomColorsExpanded] = useState(false);

  const [appVersion, setAppVersion] = useState<string>("");
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);

  useEffect(() => {
    setSizesDraft(prefs.presetSizes.join(", "));
    setColorsDraft(prefs.presetColors.join(", "));
  }, [prefs.presetSizes, prefs.presetColors]);

  // Reset transient feedback on open (zero IPC calls here so the open animation stays 60fps!)
  useEffect(() => {
    if (!open) return;
    if (!workspaceConfigured) {
      setTab("storage");
    }
    setMessage(null);
    setError(null);
    setConfirmRestore(null);
    setUpdateError(null);
  }, [open, workspaceConfigured]);

  // Load workspace status & disk backup list ONLY when the Storage tab is actually open
  useEffect(() => {
    if (!open || tab !== "storage") return;
    void refreshStorage();
  }, [open, tab]);

  // Load app version & attach updater listener ONLY when the Updates tab is open
  useEffect(() => {
    if (!open || tab !== "updates") return;
    if (!appVersion) {
      void getAppVersion()
        .then((v) => setAppVersion(v))
        .catch(() => {});
    }
    let active = true;
    let unlisten: (() => void) | null = null;
    void listenUpdateProgress((ev) => {
      if (active) setUpdateProgress(ev);
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [open, tab, appVersion]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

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
      clearViewCache();
      clearImageDataUrlCache();
      setStatus(ws);
      setMessage(t.settings.restored(filename));
      setBackups(await listBackups());
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckUpdate() {
    setUpdateChecking(true);
    setUpdateError(null);
    setUpdateProgress(null);
    try {
      const res = await checkForUpdate(prefs.includePrereleaseUpdates);
      setUpdateResult(res);
      setAppVersion(res.current_version);
    } catch (err) {
      setUpdateError(formatError(err));
    } finally {
      setUpdateChecking(false);
    }
  }

  async function handleInstallUpdate() {
    setUpdateInstalling(true);
    setUpdateError(null);
    setUpdateProgress({ stage: "downloading", downloaded: 0, total: null });
    try {
      await installPendingUpdate();
    } catch (err) {
      setUpdateError(formatError(err));
      setUpdateInstalling(false);
      setUpdateProgress(null);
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
    {
      id: "updates",
      label: lang === "en" ? "Updates" : "Cập nhật",
      icon: RefreshCw,
    },
  ];

  const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "light", label: t.theme.light, icon: Sun },
    { value: "dark", label: t.theme.dark, icon: Moon },
    { value: "system", label: t.theme.system, icon: Monitor },
  ];

  const accents: { id: AccentTheme; label: string; swatch: string }[] = [
    { id: "rose", label: lang === "en" ? "Velvet Berry" : "Hồng nhung", swatch: "#964050" },
    { id: "wine", label: lang === "en" ? "Burgundy" : "Đỏ rượu", swatch: "#7f2940" },
    { id: "sage", label: lang === "en" ? "Sage" : "Xanh dịu", swatch: "#3d6b56" },
    { id: "slate", label: lang === "en" ? "Monochrome" : "Đen trắng", swatch: "#1f171a" },
  ];

  const surfacePresets: {
    id: SurfaceThemePreset;
    label: string;
    lightBg: string;
    lightSubtle: string;
    darkBg: string;
    darkSubtle: string;
  }[] = [
    { id: "default", label: lang === "en" ? "Warm Pearl" : "Ngọc trai", lightBg: "#fbf7f6", lightSubtle: "#f4ecea", darkBg: "#141013", darkSubtle: "#251e22" },
    { id: "blush", label: "Blush", lightBg: "#fdf8f9", lightSubtle: "#f7ecef", darkBg: "#130f12", darkSubtle: "#241c21" },
    { id: "cream", label: lang === "en" ? "Cream" : "Kem ấm", lightBg: "#faf6f0", lightSubtle: "#f3ece2", darkBg: "#141210", darkSubtle: "#25211d" },
    { id: "matcha", label: "Matcha", lightBg: "#f5f9f6", lightSubtle: "#e9f2ec", darkBg: "#0e1411", darkSubtle: "#1c2821" },
    { id: "sky", label: lang === "en" ? "Mist" : "Xanh nhạt", lightBg: "#f4f7fb", lightSubtle: "#e8eff8", darkBg: "#0c111a", darkSubtle: "#1a2434" },
    { id: "lavender", label: lang === "en" ? "Lilac" : "Tím nhạt", lightBg: "#f8f6fc", lightSubtle: "#efeaf8", darkBg: "#110f19", darkSubtle: "#221e32" },
  ];

  const activeColorMode: "light" | "dark" = isDark ? "dark" : "light";
  const activeCustom =
    activeColorMode === "dark" ? prefs.customDark : prefs.customLight;
  const hasCustomColors = Object.keys(activeCustom).length > 0;

  const customColorFields: {
    key: keyof CustomPaletteOverrides;
    label: string;
    fallback: string;
  }[] = [
    {
      key: "accent",
      label: lang === "en" ? "Primary Accent" : "Màu chủ đạo",
      fallback: activeColorMode === "dark" ? "#d47385" : "#964050",
    },
    {
      key: "bg",
      label: lang === "en" ? "Main Background" : "Nền chính",
      fallback: activeColorMode === "dark" ? "#141013" : "#fbf7f6",
    },
    {
      key: "surface",
      label: lang === "en" ? "Card / Table Surface" : "Nền thẻ / bảng",
      fallback: activeColorMode === "dark" ? "#1c161a" : "#ffffff",
    },
    {
      key: "surfaceSubtle",
      label: lang === "en" ? "Secondary / Subtle" : "Màu phụ (Secondary)",
      fallback: activeColorMode === "dark" ? "#251e22" : "#f4ecea",
    },
    {
      key: "sidebar",
      label: lang === "en" ? "Sidebar" : "Thanh menu",
      fallback: activeColorMode === "dark" ? "#110d10" : "#f6efed",
    },
    {
      key: "border",
      label: lang === "en" ? "Border" : "Đường viền",
      fallback: activeColorMode === "dark" ? "#2f262c" : "#ebe0dd",
    },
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
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.nav.settings}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="animate-modal-in flex h-[min(640px,88vh)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border/90 bg-surface sm:flex-row"
      >
        {/* Left Navigation Rail */}
        <aside className="flex shrink-0 flex-row items-center justify-between gap-1 border-b border-border/80 bg-sidebar px-3 py-2.5 sm:w-48 sm:flex-col sm:items-stretch sm:justify-start sm:border-b-0 sm:border-r sm:py-4">
          <div className="hidden px-2 pb-3 sm:block">
            <h2 className="font-display text-[16px] font-medium text-foreground">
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
                  className={`flex h-9 items-center gap-2 rounded-lg px-2.5 text-left text-[13px] transition-all ${
                    active
                      ? "bg-surface font-medium text-foreground shadow-2xs ring-1 ring-border/70"
                      : "text-subtle hover:bg-surface-hover/80 hover:text-foreground"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`} strokeWidth={1.75} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden space-y-0.5 border-t border-border pt-2.5 sm:block">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOnboarding();
              }}
              className="flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                {lang === "en" ? "User guide" : "Hướng dẫn dùng"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="flex h-8 w-full items-center justify-between rounded-md px-2.5 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <span className="inline-flex items-center gap-2">
                <Keyboard className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{lang === "en" ? "Shortcuts" : "Phím tắt"}</span>
              </span>
              <kbd className="font-mono text-[10px] text-muted">?</kbd>
            </button>
          </div>
        </aside>

        {/* Right Pane */}
        <div className="flex min-h-0 flex-1 flex-col">
          <header className="flex h-13 shrink-0 items-center justify-between border-b border-border/80 px-6">
            <h3 className="font-display text-[16px] font-medium text-foreground">
              {!workspaceConfigured && tab === "storage"
                ? t.settings.firstTimeTitle
                : activeTabMeta.label}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === "en" ? "Close settings" : "Đóng cài đặt"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </header>

          <div key={tab} className="animate-view-in flex-1 overflow-y-auto px-6 py-5">
            {tab === "appearance" && (
              <div className="divide-y divide-border">
                {/* Theme */}
                <div className="pb-5">
                  <p className="text-[13px] font-medium text-foreground">
                    {lang === "en" ? "Theme" : "Chế độ hiển thị"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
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
                              ? "border-accent-soft bg-accent-soft"
                              : "border-border bg-surface hover:border-border-strong hover:bg-surface-hover"
                          }`}
                        >
                          <ThemePreview mode={opt.value} />
                          <div className="flex items-center justify-between text-xs font-medium text-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <Icon className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
                              {opt.label}
                            </span>
                            {selected && (
                              <Check className="h-3.5 w-3.5 text-accent" strokeWidth={2} />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Surface Palette Presets */}
                <div className="py-5">
                  <p className="text-[13px] font-medium text-foreground">
                    {lang === "en" ? "Surface palette" : "Bảng màu nền"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {lang === "en"
                      ? "Applies harmoniously to both Light and Dark modes."
                      : "Phối màu nền, thẻ và thanh menu hài hoà cho cả Sáng lẫn Tối."}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {surfacePresets.map((p) => {
                      const active = prefs.surfacePreset === p.id && !hasCustomColors;
                      const swBg = activeColorMode === "dark" ? p.darkBg : p.lightBg;
                      const swSub = activeColorMode === "dark" ? p.darkSubtle : p.lightSubtle;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            updatePrefs({ surfacePreset: p.id });
                            resetCustomColors(activeColorMode);
                          }}
                          className={`flex h-9 items-center justify-between rounded-md border px-2.5 text-xs font-medium transition-colors ${
                            active
                              ? "border-accent-soft bg-accent-soft text-foreground"
                              : "border-border bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <span className="inline-flex h-4 w-6 overflow-hidden rounded border border-border-strong">
                              <span className="w-1/2" style={{ backgroundColor: swBg }} />
                              <span className="w-1/2" style={{ backgroundColor: swSub }} />
                            </span>
                            <span className="truncate">{p.label}</span>
                          </span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent */}
                <div className="py-5">
                  <p className="text-[13px] font-medium text-foreground">
                    {lang === "en" ? "Accent color" : "Màu nhấn chủ đạo"}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {accents.map((a) => {
                      const active = prefs.accent === a.id && !activeCustom.accent;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            updatePrefs({ accent: a.id });
                            updateCustomColor(activeColorMode, "accent", undefined);
                          }}
                          className={`flex h-9 items-center justify-between rounded-md border px-2.5 text-xs font-medium transition-colors ${
                            active
                              ? "border-accent-soft bg-accent-soft text-foreground"
                              : "border-border bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
                              style={{ backgroundColor: a.swatch }}
                            />
                            <span className="truncate">{a.label}</span>
                          </span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Full Custom Color Pickers — lazily mounted on expand to avoid 6x macOS NSColorWell mount stall */}
                <div className="py-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomColorsExpanded((v) => !v)}
                      aria-expanded={customColorsExpanded}
                      className="group flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-foreground group-hover:text-accent">
                          {lang === "en"
                            ? `Custom colors (${activeColorMode === "dark" ? "Dark" : "Light"} mode)`
                            : `Tự phối màu (${activeColorMode === "dark" ? "Chế độ Tối" : "Chế độ Sáng"})`}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {lang === "en"
                            ? "Pick your own primary, background, card, secondary, and sidebar colors."
                            : "Tuỳ chọn riêng màu chủ đạo, nền chính, thẻ, màu phụ và thanh menu."}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden items-center -space-x-1 sm:inline-flex">
                          {customColorFields.map((field) => (
                            <span
                              key={field.key}
                              style={{
                                backgroundColor: activeCustom[field.key] ?? field.fallback,
                              }}
                              className="h-3.5 w-3.5 rounded-full border border-border-strong/90"
                            />
                          ))}
                        </span>
                        <span className="inline-flex h-7 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 text-[11px] font-medium text-subtle transition-colors group-hover:bg-surface-hover group-hover:text-foreground">
                          <span>
                            {customColorsExpanded
                              ? lang === "en"
                                ? "Hide"
                                : "Thu gọn"
                              : lang === "en"
                                ? "Customize"
                                : "Tuỳ chỉnh"}
                          </span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-150 ${
                              customColorsExpanded ? "rotate-180" : ""
                            }`}
                            strokeWidth={2}
                          />
                        </span>
                      </div>
                    </button>
                    {hasCustomColors && (
                      <button
                        type="button"
                        onClick={() => resetCustomColors(activeColorMode)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 text-[11px] font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        {lang === "en" ? "Reset colors" : "Đặt lại màu"}
                      </button>
                    )}
                  </div>

                  {customColorsExpanded && (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {customColorFields.map((field) => {
                        const val = activeCustom[field.key];
                        const displayHex = val ?? field.fallback;
                        return (
                          <div
                            key={field.key}
                            className="flex h-10 items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 text-xs"
                          >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                              <input
                                type="color"
                                value={displayHex}
                                onChange={(e) =>
                                  updateCustomColor(
                                    activeColorMode,
                                    field.key,
                                    e.target.value
                                  )
                                }
                                className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-[11.5px] font-medium text-foreground">
                                  {field.label}
                                </p>
                                <p className="font-mono text-[10px] uppercase text-muted">
                                  {val ?? (lang === "en" ? "Auto" : "Mặc định")}
                                </p>
                              </div>
                            </label>
                            {val && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateCustomColor(activeColorMode, field.key, undefined)
                                }
                                title={lang === "en" ? "Reset" : "Đặt lại"}
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-hover hover:text-foreground"
                              >
                                <X className="h-3 w-3" strokeWidth={2} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Language */}
                <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">
                      {lang === "en" ? "Language" : "Ngôn ngữ"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {lang === "en" ? "Applies immediately." : "Đổi trực tiếp không cần khởi động lại."}
                    </p>
                  </div>
                  <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
                    {languages.map((opt) => {
                      const active = lang === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLang(opt.value)}
                          className={`inline-flex h-full items-center rounded-lg px-3 text-xs font-medium transition-all ${
                            active
                              ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                              : "text-muted hover:text-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Table Density with Visual Row Previews */}
                <div className="pt-4">
                  <p className="text-[13px] font-medium text-foreground">
                    {lang === "en" ? "Table density" : "Mật độ bảng"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {lang === "en"
                      ? "Preview row height before switching."
                      : "Xem trước độ thoáng của các dòng bảng dữ liệu."}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {densities.map((d) => {
                      const active = prefs.density === d.id;
                      const isCompact = d.id === "compact";
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => updatePrefs({ density: d.id })}
                          className={`rounded-lg border p-2.5 text-left transition-colors ${
                            active
                              ? "border-accent-soft bg-accent-soft"
                              : "border-border bg-surface hover:bg-surface-hover"
                          }`}
                        >
                          <div className="mb-2 overflow-hidden rounded-md border border-border bg-surface">
                            <div className="border-b border-border bg-surface-subtle px-2 py-1">
                              <div className="h-1 w-14 rounded-full bg-muted/40" />
                            </div>
                            <div className="divide-y divide-border">
                              {Array.from({ length: isCompact ? 4 : 3 }).map((_, idx) => (
                                <div
                                  key={idx}
                                  className={`flex items-center justify-between px-2 ${
                                    isCompact ? "py-1" : "py-1.5"
                                  }`}
                                >
                                  <div className="h-1 w-16 rounded-full bg-foreground/25" />
                                  <div className="h-1 w-8 rounded-full bg-muted/35" />
                                </div>
                              ))}
                            </div>
                          </div>
                          <span className="flex items-center justify-between text-xs font-medium text-foreground">
                            <span>{d.label}</span>
                            {active && (
                              <Check className="h-3.5 w-3.5 text-accent" strokeWidth={2} />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Calendar Grid Event Style: Compact / Stacked / Details */}
                <div className="pt-5">
                  <p className="text-[13px] font-medium text-foreground">
                    {lang === "en"
                      ? "Calendar event style"
                      : "Kiểu hiển thị sự kiện trên lịch"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {lang === "en"
                      ? "Choose how events appear inside each month cell."
                      : "Chọn cách hiển thị sự kiện trong các ô ngày của lưới lịch tháng."}
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: "compact",
                          label: lang === "en" ? "Compact" : "Gọn (Compact)",
                          desc:
                            lang === "en"
                              ? "Clean color dots under each date"
                              : "Chỉ hiện chấm màu dưới mỗi ngày",
                        },
                        {
                          id: "stacked",
                          label: lang === "en" ? "Stacked" : "Xếp chồng (Stacked)",
                          desc:
                            lang === "en"
                              ? "Stacked color bars with titles"
                              : "Dải màu xếp chồng hiện tên sự kiện",
                        },
                        {
                          id: "details",
                          label: lang === "en" ? "Details" : "Chi tiết (Details)",
                          desc:
                            lang === "en"
                              ? "2-line cards with time & channel"
                              : "Thẻ 2 dòng hiện giờ & kênh/ghi chú",
                        },
                      ] as {
                        id: CalendarEventStyle;
                        label: string;
                        desc: string;
                      }[]
                    ).map((opt) => {
                      const active = prefs.calendarEventStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updatePrefs({ calendarEventStyle: opt.id })
                          }
                          className={`rounded-lg border p-2.5 text-left transition-colors ${
                            active
                              ? "border-accent-soft bg-accent-soft"
                              : "border-border bg-surface hover:bg-surface-hover"
                          }`}
                        >
                          {/* Miniature visual preview matching Apple Calendar Compact / Stacked / Details */}
                          <div className="mb-2 h-14 overflow-hidden rounded-md border border-border bg-surface p-1.5">
                            {opt.id === "compact" && (
                              <div className="flex h-full flex-col items-center justify-center gap-1.5">
                                <div className="h-2.5 w-2.5 rounded-full bg-foreground/70" />
                                <div className="flex items-center gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                </div>
                              </div>
                            )}
                            {opt.id === "stacked" && (
                              <div className="space-y-1">
                                <div className="h-1.5 w-2.5 rounded-full bg-foreground/45" />
                                <div className="flex h-2.5 items-center rounded-sm border-l-2 border-accent bg-accent/20 px-1">
                                  <span className="h-1 w-11 rounded-full bg-foreground/45" />
                                </div>
                                <div className="flex h-2.5 items-center rounded-sm border-l-2 border-amber-500 bg-amber-500/20 px-1">
                                  <span className="h-1 w-9 rounded-full bg-foreground/35" />
                                </div>
                              </div>
                            )}
                            {opt.id === "details" && (
                              <div className="space-y-1">
                                <div className="h-1.5 w-2.5 rounded-full bg-foreground/45" />
                                <div className="rounded-sm border-l-2 border-accent bg-accent/15 px-1 py-0.5">
                                  <div className="h-1 w-12 rounded-full bg-foreground/50" />
                                  <div className="mt-0.5 h-1 w-8 rounded-full bg-muted/45" />
                                </div>
                                <div className="rounded-sm border-l-2 border-emerald-600 bg-emerald-500/15 px-1 py-0.5">
                                  <div className="h-1 w-10 rounded-full bg-foreground/45" />
                                </div>
                              </div>
                            )}
                          </div>
                          <span className="flex items-center justify-between text-xs font-medium text-foreground">
                            <span className="truncate">{opt.label}</span>
                            {active && (
                              <Check
                                className="h-3.5 w-3.5 shrink-0 text-accent"
                                strokeWidth={2}
                              />
                            )}
                          </span>
                          <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === "defaults" && (
              <div className="divide-y divide-border">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                  <div className="max-w-sm">
                    <p className="text-[13px] font-medium text-foreground">
                      {lang === "en" ? "FX conversion fee" : "Phí chuyển đổi ngoại tệ"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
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
                      className="h-9 w-24 rounded-md border border-border-strong bg-surface px-3 text-right text-sm tabular-nums text-foreground outline-none focus:border-accent"
                    />
                    <span className="text-xs text-muted">%</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="max-w-sm">
                    <p className="text-[13px] font-medium text-foreground">
                      {lang === "en" ? "Low-stock alert" : "Cảnh báo sắp hết hàng"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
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
                      className="h-9 w-24 rounded-md border border-border-strong bg-surface px-3 text-right text-sm tabular-nums text-foreground outline-none focus:border-accent"
                    />
                    <span className="text-xs text-muted">
                      {lang === "en" ? "pcs" : "cái"}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 py-4">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">
                      {lang === "en" ? "Quick-pick sizes & colors" : "Size & Màu chọn nhanh"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {lang === "en"
                        ? "Comma-separated values for bulk SKU entry."
                        : "Cách nhau bằng dấu phẩy, dùng cho bảng nhập nhanh nhiều SKU."}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-subtle">
                        {lang === "en" ? "Sizes" : "Size"}
                      </span>
                      <input
                        value={sizesDraft}
                        onChange={(e) => setSizesDraft(e.target.value)}
                        onBlur={commitPresets}
                        className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-subtle">
                        {lang === "en" ? "Colors" : "Màu"}
                      </span>
                      <input
                        value={colorsDraft}
                        onChange={(e) => setColorsDraft(e.target.value)}
                        onBlur={commitPresets}
                        className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-2 py-4">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">
                      {lang === "en" ? "Receipt footer note" : "Chân trang hoá đơn"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {lang === "en"
                        ? "Printed at the bottom of receipts and Zalo/IG order summaries."
                        : "In ở cuối phiếu bán lẻ và tin nhắn sao chép gửi khách Zalo / IG."}
                    </p>
                  </div>
                  <input
                    type="text"
                    value={prefs.invoiceFooterNote}
                    onChange={(e) => updatePrefs({ invoiceFooterNote: e.target.value })}
                    placeholder="Đổi size trong 3 ngày · IG: @emxinh.house"
                    className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
                  />
                </div>

                <div className="flex items-center justify-between pt-4">
                  <p className="text-xs text-muted">
                    {lang === "en"
                      ? "Reset appearance and defaults."
                      : "Khôi phục lại cài đặt ban đầu."}
                  </p>
                  <button
                    type="button"
                    onClick={resetPrefs}
                    className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    {lang === "en" ? "Reset defaults" : "Đặt lại mặc định"}
                  </button>
                </div>
              </div>
            )}

            {tab === "storage" && (
              <div className="space-y-5">
                {loading && !status ? (
                  <p className="py-6 text-xs text-muted">
                    {t.settings.loading}
                  </p>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      <div>
                        <p className="text-[13px] font-medium text-foreground">
                          {status?.configured
                            ? t.settings.folderTitle
                            : t.settings.firstTimeTitle}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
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
                          className="h-9 flex-1 rounded-md border border-border-strong bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-accent"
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
                        <div className="border-t border-border pt-5">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-[13px] font-medium text-foreground">
                              {t.settings.dbStatusTitle}
                            </p>
                            <button
                              type="button"
                              onClick={handleCreateBackup}
                              disabled={busy}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
                            >
                              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                              {t.settings.backupNow}
                            </button>
                          </div>

                          <dl className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border border-border bg-surface-subtle/70 px-4 py-3 text-xs">
                            <div>
                              <dt className="text-muted">
                                {t.settings.dbSize}
                              </dt>
                              <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                                {formatBytes(status.db_size_bytes)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-muted">
                                {t.settings.tableCount}
                              </dt>
                              <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                                {status.table_count}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-muted">
                                {t.settings.backupCount}
                              </dt>
                              <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                                {status.backup_count}
                              </dd>
                            </div>
                          </dl>

                          <div className="mt-2.5 space-y-0.5 font-mono text-[11px] text-muted">
                            <p className="truncate">DB: {status.layout.db_path}</p>
                            <p className="truncate">Backups: {status.layout.backups_dir}</p>
                            <p className="truncate">Exports: {status.layout.exports_dir}</p>
                          </div>
                        </div>

                        <div className="border-t border-border pt-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[13px] font-medium text-foreground">
                              {t.settings.backupListTitle}
                            </p>
                            <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] text-muted">
                              {lang === "en"
                                ? "Auto-backup daily · keeps 14 days"
                                : "Tự sao lưu mỗi ngày · giữ 14 bản gần nhất"}
                            </span>
                          </div>

                          {backups.length === 0 ? (
                            <p className="mt-2 text-xs text-muted">
                              {t.settings.noBackups}
                            </p>
                          ) : (
                            <ul className="mt-2 divide-y divide-border">
                              {backups.map((b) => {
                                const awaitingConfirm = confirmRestore === b.filename;
                                const tag = b.filename.includes("-daily-")
                                  ? lang === "en"
                                    ? "Daily auto"
                                    : "Tự động"
                                  : b.filename.includes("-pre-import")
                                    ? lang === "en"
                                      ? "Pre-import"
                                      : "Trước import"
                                    : b.filename.includes("-pre-restore")
                                      ? lang === "en"
                                        ? "Pre-restore"
                                        : "Trước khôi phục"
                                      : lang === "en"
                                        ? "Manual"
                                        : "Thủ công";
                                return (
                                  <li
                                    key={b.filename}
                                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 text-[10.5px] font-medium text-subtle">
                                          {tag}
                                        </span>
                                        <p className="truncate font-mono text-[11.5px] text-foreground">
                                          {b.filename}
                                        </p>
                                      </div>
                                      <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                                        {formatUnixTime(b.created_unix_secs, lang)} ·{" "}
                                        {formatBytes(b.size_bytes)}
                                      </p>
                                    </div>
                                    {awaitingConfirm ? (
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setConfirmRestore(null)}
                                          className="inline-flex h-7 items-center rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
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
                                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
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

            {tab === "updates" && (
              <div className="divide-y divide-border">
                {/* Clean editorial status header */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        updateResult?.available
                          ? "border-accent-soft bg-accent-soft text-accent"
                          : updateResult && !updateResult.available
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "border-border bg-surface-subtle text-muted"
                      }`}
                    >
                      {updateChecking ? (
                        <RefreshCw className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                      ) : updateResult?.available ? (
                        <ArrowUpCircle className="h-5 w-5" strokeWidth={1.75} />
                      ) : updateResult && !updateResult.available ? (
                        <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
                      ) : (
                        <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold tracking-tight text-foreground">
                          emxinh.house
                        </p>
                        <span className="rounded-md border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-subtle tabular-nums">
                          v{appVersion || "—"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {updateChecking
                          ? lang === "en"
                            ? "Checking GitHub Releases..."
                            : "Đang kiểm tra bản phát hành mới..."
                          : updateResult?.available
                            ? lang === "en"
                              ? `Version ${updateResult.latest_version} is ready to install.`
                              : `Đã có phiên bản ${updateResult.latest_version}.`
                            : updateResult && !updateResult.available
                              ? lang === "en"
                                ? "You are running the latest version."
                                : "Bạn đang dùng phiên bản mới nhất."
                              : lang === "en"
                                ? "Check for signed desktop updates."
                                : "Kiểm tra và cài đặt bản mới ngay trong app."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={updateChecking || updateInstalling}
                    onClick={() => void handleCheckUpdate()}
                    className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                      updateResult?.available
                        ? "border border-border-strong bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                        : "btn-accent"
                    }`}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${updateChecking ? "animate-spin" : ""}`}
                      strokeWidth={1.75}
                    />
                    <span>
                      {updateChecking
                        ? lang === "en"
                          ? "Checking..."
                          : "Đang kiểm tra..."
                        : lang === "en"
                          ? "Check now"
                          : "Kiểm tra"}
                    </span>
                  </button>
                </div>

                {/* Error feedback */}
                {updateError && (
                  <div className="py-4">
                    <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>{updateError}</span>
                    </div>
                  </div>
                )}

                {/* Available update details & progress */}
                {updateResult && updateResult.available && (
                  <div className="animate-view-in space-y-4 py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-foreground tabular-nums">
                          v{updateResult.current_version} → v{updateResult.latest_version}
                        </span>
                        {updateResult.is_prerelease && (
                          <span className="rounded-md border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted">
                            Pre-release
                          </span>
                        )}
                      </div>
                      {updateResult.pub_date && (
                        <span className="text-xs tabular-nums text-muted">
                          {new Date(updateResult.pub_date).toLocaleDateString(
                            lang === "en" ? "en-US" : "vi-VN"
                          )}
                        </span>
                      )}
                    </div>

                    {updateResult.notes && (
                      <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-surface-subtle/50 px-4 py-3 text-xs leading-relaxed text-subtle">
                        {parseReleaseLines(updateResult.notes).map((line, i) =>
                          line.kind === "heading" ? (
                            <p
                              key={i}
                              className="pt-1 text-[11.5px] font-semibold text-foreground first:pt-0"
                            >
                              {line.text}
                            </p>
                          ) : line.kind === "bullet" ? (
                            <p key={i} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted" />
                              <span>{line.text}</span>
                            </p>
                          ) : (
                            <p key={i}>{line.text}</p>
                          )
                        )}
                      </div>
                    )}

                    {updateInstalling && updateProgress && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-subtle tabular-nums">
                          <span>
                            {updateProgress.stage === "installing"
                              ? lang === "en"
                                ? "Installing update..."
                                : "Đang cài bản mới..."
                              : updateProgress.stage === "restarting"
                                ? lang === "en"
                                  ? "Restarting app..."
                                  : "Đang mở lại ứng dụng..."
                                : lang === "en"
                                  ? "Downloading package..."
                                  : "Đang tải bản cập nhật..."}
                          </span>
                          {updateProgress.total ? (
                            <span className="font-mono text-[11px] text-muted">
                              {Math.min(
                                100,
                                Math.round(
                                  (updateProgress.downloaded / updateProgress.total) * 100
                                )
                              )}
                              % · {formatBytes(updateProgress.downloaded)} /{" "}
                              {formatBytes(updateProgress.total)}
                            </span>
                          ) : updateProgress.downloaded > 0 ? (
                            <span className="font-mono text-[11px] text-muted">
                              {formatBytes(updateProgress.downloaded)}
                            </span>
                          ) : null}
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300 ease-out"
                            style={{
                              width:
                                updateProgress.stage !== "downloading"
                                  ? "100%"
                                  : updateProgress.total
                                    ? `${Math.min(100, Math.round((updateProgress.downloaded / updateProgress.total) * 100))}%`
                                    : "30%",
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-muted">
                        {lang === "en"
                          ? "App will restart after installing."
                          : "Ứng dụng sẽ tự mở lại sau khi cài xong."}
                      </span>
                      <button
                        type="button"
                        disabled={updateInstalling}
                        onClick={() => void handleInstallUpdate()}
                        className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-medium disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>
                          {updateInstalling
                            ? lang === "en"
                              ? "Installing..."
                              : "Đang cập nhật..."
                            : lang === "en"
                              ? "Install update"
                              : "Cập nhật ngay"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Notice if no signed manifest yet */}
                {updateResult && !updateResult.available && !updateResult.has_updater_manifest && (
                  <div className="py-4 text-xs text-muted">
                    {lang === "en"
                      ? "In-app updates become available starting from the next signed release."
                      : "Cập nhật trực tiếp sẽ khả dụng từ bản phát hành có chữ ký tiếp theo."}
                  </div>
                )}

                {/* Clean Switch Row: Pre-release channel */}
                <div className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">
                      {lang === "en" ? "Pre-release channel" : "Nhận bản thử nghiệm (v0.x)"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {lang === "en"
                        ? "Check early v0.x builds before the stable 1.0 release."
                        : "Kiểm tra cả các bản v0.x trước khi ra mắt bản chính thức 1.0."}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.includePrereleaseUpdates}
                    onClick={() =>
                      updatePrefs({
                        includePrereleaseUpdates: !prefs.includePrereleaseUpdates,
                      })
                    }
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-accent/25 ${
                      prefs.includePrereleaseUpdates
                        ? "bg-[var(--accent)]"
                        : "bg-border-strong"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-surface shadow-xs transition-transform duration-150 ${
                        prefs.includePrereleaseUpdates
                          ? "translate-x-4"
                          : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>

                {/* Data safety note */}
                <div className="flex items-center gap-2.5 pt-4 text-xs text-muted">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-subtle" strokeWidth={1.75} />
                  <span>
                    {lang === "en"
                      ? "Updates are cryptographically verified and never touch your local database folder."
                      : "Bản cập nhật được xác thực chữ ký và không ảnh hưởng tới thư mục dữ liệu local."}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
