import { useCallback, useEffect, useMemo, useState } from "react";

export interface TableColumnSpec {
  key: string;
  label: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
  align?: "left" | "right" | "center";
  locked?: boolean;
}

interface StoredTableLayout {
  widths: Record<string, number>;
  hidden: string[];
  order: string[];
}

const STORAGE_PREFIX = "emxinhhouse-table-layout:";

function readStoredLayout(tableId: string): StoredTableLayout {
  if (typeof window === "undefined") {
    return { widths: {}, hidden: [], order: [] };
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${tableId}`);
    if (!raw) return { widths: {}, hidden: [], order: [] };
    const parsed = JSON.parse(raw) as Partial<StoredTableLayout>;
    return {
      widths:
        parsed.widths && typeof parsed.widths === "object" ? parsed.widths : {},
      hidden: Array.isArray(parsed.hidden)
        ? parsed.hidden.filter((x): x is string => typeof x === "string")
        : [],
      order: Array.isArray(parsed.order)
        ? parsed.order.filter((x): x is string => typeof x === "string")
        : [],
    };
  } catch {
    return { widths: {}, hidden: [], order: [] };
  }
}

function writeStoredLayout(tableId: string, layout: StoredTableLayout) {
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${tableId}`,
      JSON.stringify(layout)
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function useTableLayout(tableId: string, columns: TableColumnSpec[]) {
  const [stored, setStored] = useState<StoredTableLayout>(() =>
    readStoredLayout(tableId)
  );

  // Reload if tableId changes
  useEffect(() => {
    setStored(readStoredLayout(tableId));
  }, [tableId]);

  const specByKey = useMemo(() => {
    const map = new Map<string, TableColumnSpec>();
    for (const c of columns) map.set(c.key, c);
    return map;
  }, [columns]);

  // Reconcile stored order with current column definitions
  const orderedKeys = useMemo(() => {
    const validKeys = new Set(columns.map((c) => c.key));
    const seen = new Set<string>();
    const out: string[] = [];

    for (const k of stored.order) {
      if (validKeys.has(k) && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
    for (const c of columns) {
      if (!seen.has(c.key)) {
        seen.add(c.key);
        out.push(c.key);
      }
    }
    return out;
  }, [columns, stored.order]);

  const orderedColumns = useMemo(
    () =>
      orderedKeys
        .map((k) => specByKey.get(k))
        .filter((c): c is TableColumnSpec => Boolean(c)),
    [orderedKeys, specByKey]
  );

  const hiddenSet = useMemo(() => {
    const set = new Set<string>();
    for (const k of stored.hidden) {
      const spec = specByKey.get(k);
      if (spec && !spec.locked) set.add(k);
    }
    return set;
  }, [stored.hidden, specByKey]);

  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => !hiddenSet.has(c.key)),
    [orderedColumns, hiddenSet]
  );

  const widths = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of columns) {
      const min = c.minWidth ?? 72;
      const max = c.maxWidth ?? 640;
      const raw = stored.widths[c.key];
      map[c.key] =
        typeof raw === "number" && Number.isFinite(raw)
          ? Math.max(min, Math.min(max, Math.round(raw)))
          : c.defaultWidth;
    }
    return map;
  }, [columns, stored.widths]);

  const totalWidth = useMemo(
    () => visibleColumns.reduce((sum, c) => sum + (widths[c.key] ?? c.defaultWidth), 0),
    [visibleColumns, widths]
  );

  const updateStored = useCallback(
    (updater: (prev: StoredTableLayout) => StoredTableLayout) => {
      setStored((prev) => {
        const next = updater(prev);
        writeStoredLayout(tableId, next);
        return next;
      });
    },
    [tableId]
  );

  const setWidth = useCallback(
    (key: string, nextPx: number) => {
      const spec = specByKey.get(key);
      if (!spec) return;
      const min = spec.minWidth ?? 72;
      const max = spec.maxWidth ?? 640;
      const clamped = Math.max(min, Math.min(max, Math.round(nextPx)));
      updateStored((prev) => ({
        ...prev,
        widths: { ...prev.widths, [key]: clamped },
      }));
    },
    [specByKey, updateStored]
  );

  const resetWidth = useCallback(
    (key: string) => {
      updateStored((prev) => {
        const nextWidths = { ...prev.widths };
        delete nextWidths[key];
        return { ...prev, widths: nextWidths };
      });
    },
    [updateStored]
  );

  const toggleColumn = useCallback(
    (key: string) => {
      const spec = specByKey.get(key);
      if (!spec || spec.locked) return;
      updateStored((prev) => {
        const currentlyHidden = prev.hidden.includes(key);
        if (currentlyHidden) {
          return { ...prev, hidden: prev.hidden.filter((k) => k !== key) };
        }
        // Keep at least 1 visible column
        const visibleCount = columns.filter(
          (c) => c.locked || !prev.hidden.includes(c.key)
        ).length;
        if (visibleCount <= 1) return prev;
        return { ...prev, hidden: [...prev.hidden, key] };
      });
    },
    [columns, specByKey, updateStored]
  );

  const moveColumn = useCallback(
    (key: string, delta: -1 | 1) => {
      updateStored((prev) => {
        const baseOrder = orderedKeys.slice();
        const idx = baseOrder.indexOf(key);
        const target = idx + delta;
        if (idx < 0 || target < 0 || target >= baseOrder.length) return prev;
        const [item] = baseOrder.splice(idx, 1);
        baseOrder.splice(target, 0, item);
        return { ...prev, order: baseOrder };
      });
    },
    [orderedKeys, updateStored]
  );

  const reorderColumn = useCallback(
    (sourceKey: string, targetKey: string) => {
      if (sourceKey === targetKey) return;
      updateStored((prev) => {
        const baseOrder = orderedKeys.slice();
        const fromIdx = baseOrder.indexOf(sourceKey);
        const toIdx = baseOrder.indexOf(targetKey);
        if (fromIdx < 0 || toIdx < 0) return prev;
        const [item] = baseOrder.splice(fromIdx, 1);
        baseOrder.splice(toIdx, 0, item);
        return { ...prev, order: baseOrder };
      });
    },
    [orderedKeys, updateStored]
  );

  const resetLayout = useCallback(() => {
    const empty: StoredTableLayout = { widths: {}, hidden: [], order: [] };
    setStored(empty);
    try {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${tableId}`);
    } catch {
      // ignore
    }
  }, [tableId]);

  const isCustomized =
    Object.keys(stored.widths).length > 0 ||
    stored.hidden.length > 0 ||
    stored.order.length > 0;

  return {
    orderedColumns,
    visibleColumns,
    widths,
    totalWidth,
    hiddenSet,
    setWidth,
    resetWidth,
    toggleColumn,
    moveColumn,
    reorderColumn,
    resetLayout,
    isCustomized,
  };
}

export type TableLayoutController = ReturnType<typeof useTableLayout>;
