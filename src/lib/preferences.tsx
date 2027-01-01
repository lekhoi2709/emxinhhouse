import { createContext, ReactNode, useContext, useEffect, useState } from "react";

export type DensityMode = "comfortable" | "compact";
export type CalendarEventStyle = "compact" | "stacked" | "details";
export type AccentTheme = "rose" | "wine" | "sage" | "slate";
export type SurfaceThemePreset =
  | "default"
  | "blush"
  | "cream"
  | "matcha"
  | "sky"
  | "lavender";

export interface CustomPaletteOverrides {
  accent?: string;
  bg?: string;
  surface?: string;
  surfaceSubtle?: string;
  sidebar?: string;
  border?: string;
}

export interface UserPreferences {
  density: DensityMode;
  calendarEventStyle: CalendarEventStyle;
  accent: AccentTheme;
  surfacePreset: SurfaceThemePreset;
  customLight: CustomPaletteOverrides;
  customDark: CustomPaletteOverrides;
  defaultFxFeePercent: number;
  lowStockThreshold: number;
  presetSizes: string[];
  presetColors: string[];
  hiddenColumns: Record<string, string[]>;
  includePrereleaseUpdates: boolean;
  invoiceFooterNote: string;
}

const STORAGE_KEY = "emxinhhouse-prefs-v1";

export const DEFAULT_PREFERENCES: UserPreferences = {
  density: "comfortable",
  calendarEventStyle: "stacked",
  accent: "rose",
  surfacePreset: "default",
  customLight: {},
  customDark: {},
  defaultFxFeePercent: 3.0,
  lowStockThreshold: 3,
  presetSizes: ["XS", "S", "M", "L", "XL", "Freesize"],
  presetColors: ["Trắng", "Đen", "Hồng", "Đỏ", "Vàng", "Xanh Navy", "Xám", "Nâu"],
  hiddenColumns: {},
  includePrereleaseUpdates: true,
  invoiceFooterNote: "Đổi size trong 3 ngày · Cảm ơn bạn đã ủng hộ emxinh.house",
};

function parseHexRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex: string, factor: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb.map((v) =>
    Math.max(0, Math.min(255, Math.round(v * factor)))
  );
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function contrastForeground(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return "#ffffff";
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45 ? "#09090b" : "#ffffff";
}

function applyCustomPaletteVars(overrides: CustomPaletteOverrides, isDark: boolean) {
  const root = document.documentElement;
  const setOrRemove = (prop: string, val?: string) => {
    if (val && val.trim()) root.style.setProperty(prop, val);
    else root.style.removeProperty(prop);
  };

  setOrRemove("--bg", overrides.bg);
  setOrRemove("--surface", overrides.surface);
  setOrRemove("--surface-subtle", overrides.surfaceSubtle);
  setOrRemove(
    "--surface-hover",
    overrides.surfaceSubtle
      ? shadeHex(overrides.surfaceSubtle, isDark ? 1.18 : 0.96)
      : undefined
  );
  setOrRemove("--sidebar-bg", overrides.sidebar);
  setOrRemove("--border", overrides.border);
  setOrRemove(
    "--border-strong",
    overrides.border
      ? shadeHex(overrides.border, isDark ? 1.25 : 0.92)
      : undefined
  );

  if (overrides.accent && parseHexRgb(overrides.accent)) {
    const rgb = parseHexRgb(overrides.accent)!;
    root.style.setProperty("--accent", overrides.accent);
    root.style.setProperty(
      "--accent-hover",
      shadeHex(overrides.accent, isDark ? 0.9 : 0.86)
    );
    root.style.setProperty("--accent-fg", contrastForeground(overrides.accent));
    root.style.setProperty("--accent-text", overrides.accent);
    root.style.setProperty(
      "--accent-soft",
      `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${isDark ? 0.16 : 0.1})`
    );
    root.style.setProperty(
      "--accent-border",
      `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.42)`
    );
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-hover");
    root.style.removeProperty("--accent-fg");
    root.style.removeProperty("--accent-text");
    root.style.removeProperty("--accent-soft");
    root.style.removeProperty("--accent-border");
  }
}

function loadPreferences(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      calendarEventStyle:
        parsed.calendarEventStyle === "compact" ||
        parsed.calendarEventStyle === "stacked" ||
        parsed.calendarEventStyle === "details"
          ? parsed.calendarEventStyle
          : "stacked",
      surfacePreset: parsed.surfacePreset ?? "default",
      customLight:
        parsed.customLight && typeof parsed.customLight === "object"
          ? parsed.customLight
          : {},
      customDark:
        parsed.customDark && typeof parsed.customDark === "object"
          ? parsed.customDark
          : {},
      presetSizes:
        Array.isArray(parsed.presetSizes) && parsed.presetSizes.length > 0
          ? parsed.presetSizes
          : DEFAULT_PREFERENCES.presetSizes,
      presetColors:
        Array.isArray(parsed.presetColors) && parsed.presetColors.length > 0
          ? parsed.presetColors
          : DEFAULT_PREFERENCES.presetColors,
      hiddenColumns:
        parsed.hiddenColumns && typeof parsed.hiddenColumns === "object"
          ? parsed.hiddenColumns
          : {},
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

interface PreferencesContextValue {
  prefs: UserPreferences;
  updatePrefs: (patch: Partial<UserPreferences>) => void;
  updateCustomColor: (
    mode: "light" | "dark",
    key: keyof CustomPaletteOverrides,
    hex?: string
  ) => void;
  resetCustomColors: (mode: "light" | "dark") => void;
  resetPrefs: () => void;
  isColumnVisible: (tableId: string, colKey: string) => boolean;
  toggleColumn: (tableId: string, colKey: string) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UserPreferences>(loadPreferences);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.density = prefs.density;
    root.dataset.accent = prefs.accent;
    root.dataset.surface = prefs.surfacePreset;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));

    const syncVars = () => {
      const isDark = root.classList.contains("dark");
      applyCustomPaletteVars(isDark ? prefs.customDark : prefs.customLight, isDark);
    };
    syncVars();

    const observer = new MutationObserver(syncVars);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [prefs]);

  function updatePrefs(patch: Partial<UserPreferences>) {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }

  function updateCustomColor(
    mode: "light" | "dark",
    key: keyof CustomPaletteOverrides,
    hex?: string
  ) {
    setPrefs((prev) => {
      const field = mode === "dark" ? "customDark" : "customLight";
      const nextMap = { ...prev[field] };
      if (hex && hex.trim()) nextMap[key] = hex;
      else delete nextMap[key];
      return { ...prev, [field]: nextMap };
    });
  }

  function resetCustomColors(mode: "light" | "dark") {
    setPrefs((prev) => ({
      ...prev,
      ...(mode === "dark" ? { customDark: {} } : { customLight: {} }),
    }));
  }

  function resetPrefs() {
    setPrefs(DEFAULT_PREFERENCES);
  }

  function isColumnVisible(tableId: string, colKey: string): boolean {
    const hidden = prefs.hiddenColumns[tableId] ?? [];
    return !hidden.includes(colKey);
  }

  function toggleColumn(tableId: string, colKey: string) {
    setPrefs((prev) => {
      const current = prev.hiddenColumns[tableId] ?? [];
      const next = current.includes(colKey)
        ? current.filter((k) => k !== colKey)
        : [...current, colKey];
      return {
        ...prev,
        hiddenColumns: {
          ...prev.hiddenColumns,
          [tableId]: next,
        },
      };
    });
  }

  return (
    <PreferencesContext.Provider
      value={{
        prefs,
        updatePrefs,
        updateCustomColor,
        resetCustomColors,
        resetPrefs,
        isColumnVisible,
        toggleColumn,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used inside PreferencesProvider");
  }
  return ctx;
}

/** Calculates suggested VND foreign-exchange fee from total paid VND using user's default %. */
export function estimateFxFeeVnd(paidVnd: number, feePercent: number): number {
  if (paidVnd <= 0 || feePercent <= 0) return 0;
  return Math.round((paidVnd * feePercent) / (100 + feePercent));
}
