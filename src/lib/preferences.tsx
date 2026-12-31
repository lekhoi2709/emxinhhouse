import { createContext, ReactNode, useContext, useEffect, useState } from "react";

export type DensityMode = "comfortable" | "compact";
export type AccentTheme = "rose" | "wine" | "sage" | "slate";

export interface UserPreferences {
  density: DensityMode;
  accent: AccentTheme;
  defaultFxFeePercent: number;
  lowStockThreshold: number;
  presetSizes: string[];
  presetColors: string[];
  hiddenColumns: Record<string, string[]>;
}

const STORAGE_KEY = "emxinhhouse-prefs-v1";

export const DEFAULT_PREFERENCES: UserPreferences = {
  density: "comfortable",
  accent: "rose",
  defaultFxFeePercent: 3.0,
  lowStockThreshold: 3,
  presetSizes: ["XS", "S", "M", "L", "XL", "Freesize"],
  presetColors: ["Trắng", "Đen", "Hồng", "Đỏ", "Vàng", "Xanh Navy", "Xám", "Nâu"],
  hiddenColumns: {},
};

function loadPreferences(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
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
  resetPrefs: () => void;
  isColumnVisible: (tableId: string, colKey: string) => boolean;
  toggleColumn: (tableId: string, colKey: string) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UserPreferences>(loadPreferences);

  useEffect(() => {
    document.documentElement.dataset.density = prefs.density;
    document.documentElement.dataset.accent = prefs.accent;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  }, [prefs]);

  function updatePrefs(patch: Partial<UserPreferences>) {
    setPrefs((prev) => ({ ...prev, ...patch }));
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
      value={{ prefs, updatePrefs, resetPrefs, isColumnVisible, toggleColumn }}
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
  // paid_vnd = base * (1 + r) => fee = paid_vnd * r / (1 + r)
  return Math.round((paidVnd * feePercent) / (100 + feePercent));
}
