import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ChevronRight,
  ClipboardCheck,
  History,
  Info,
  Pencil,
  Percent,
  Search,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { StatsStrip } from "@/components/ui/StatsStrip";
import { StatusDot } from "@/components/ui/StatusDot";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
  useTableSort,
} from "@/components/ui/TableControls";
import { EmptyState, TableSkeleton } from "@/components/ui/TableSkeleton";
import { useToast } from "@/components/ui/Toast";
import {
  bulkUpdateVariantPrices,
  updateVariant,
} from "@/features/products/api";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import { extractErrorMessage, formatVnd, parseVnd } from "@/lib/format";
import { deleteCached, getCached, setCached } from "@/lib/viewCache";
import {
  InventoryItem,
  InventoryResponse,
  StockAdjustmentReason,
  StockFilter,
  StockMovementView,
  adjustStock,
  listInventory,
  listStockMovements,
} from "./api";

function formatTimestamp(iso: string, lang: "vi" | "en"): string {
  if (!iso) return "—";
  const normalized = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z";
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === "en" ? "en-US" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function calcMarginPct(
  cost: number | null | undefined,
  price: number | null | undefined
): number | null {
  if (cost == null || price == null || price <= 0) return null;
  return Math.round(((price - cost) / price) * 100);
}

export function InventoryView() {
  const { t, lang } = useI18n();
  const { prefs } = usePreferences();
  const toast = useToast();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const { sort, toggleSort } = useTableSort();

  const [activeTab, setActiveTab] = useState<"stock" | "ledger">("stock");
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [priceFilter, setPriceFilter] = useState<"all" | "unpriced" | "thin_margin">(() => {
    const initial = getCached<"unpriced" | "thin_margin">("inventory:initial_price_filter");
    if (initial) {
      deleteCached("inventory:initial_price_filter");
      return initial;
    }
    return "all";
  });

  const invColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "product", label: t.inventory.colProduct, defaultWidth: 260, minWidth: 150, locked: true },
      { key: "colorSize", label: t.inventory.colColorSize, defaultWidth: 140, minWidth: 95 },
      { key: "stock", label: t.inventory.colStock, defaultWidth: 92, minWidth: 72, align: "right" },
      { key: "unitCost", label: t.inventory.colUnitCost, defaultWidth: 135, minWidth: 100, align: "right" },
      { key: "salePrice", label: t.inventory.colSalePrice, defaultWidth: 135, minWidth: 100, align: "right" },
      { key: "margin", label: lang === "en" ? "Margin" : "Biên LN", defaultWidth: 96, minWidth: 78, align: "right" },
      { key: "value", label: t.inventory.colValue, defaultWidth: 145, minWidth: 105, align: "right" },
    ],
    [t, lang]
  );

  const ledgerColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "time", label: t.inventory.colTime, defaultWidth: 155, minWidth: 125 },
      { key: "product", label: t.inventory.colProduct, defaultWidth: 240, minWidth: 140, locked: true },
      { key: "reason", label: t.inventory.colReason, defaultWidth: 145, minWidth: 110 },
      { key: "delta", label: t.inventory.colDelta, defaultWidth: 92, minWidth: 76, align: "right" },
      { key: "unitCost", label: t.inventory.colUnitCost, defaultWidth: 130, minWidth: 100, align: "right" },
      { key: "ref", label: t.inventory.colRef, defaultWidth: 220, minWidth: 120 },
    ],
    [t]
  );

  const invLayout = useTableLayout("inventory_table", invColumnSpecs);
  const ledgerLayout = useTableLayout("inventory_ledger_table", ledgerColumnSpecs);

  const cachedInv = getCached<InventoryResponse>("inventory:all");
  const cachedLedger = getCached<StockMovementView[]>("inventory:ledger");
  const [data, setData] = useState<InventoryResponse | null>(cachedInv ?? null);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [loading, setLoading] = useState(!cachedInv);
  const [error, setError] = useState<string | null>(null);

  // Full ledger tab state
  const [allMovements, setAllMovements] = useState<StockMovementView[]>(cachedLedger ?? []);
  const [allLedgerLoading, setAllLedgerLoading] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");

  // Per-SKU history pop-up modal state
  const [modalSku, setModalSku] = useState<InventoryItem | null>(null);
  const [skuMovements, setSkuMovements] = useState<StockMovementView[]>([]);
  const [skuLedgerLoading, setSkuLedgerLoading] = useState(false);
  const [modalEditingPrice, setModalEditingPrice] = useState(false);
  const [modalPriceVal, setModalPriceVal] = useState("");

  // Notice banner
  const [notice, setNotice] = useState<string | null>(null);

  // Manual Stock Adjustment / Stocktake modal state
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjVariantId, setAdjVariantId] = useState<number | "">("");
  const [adjMode, setAdjMode] = useState<"set_exact" | "delta">("set_exact");
  const [adjValue, setAdjValue] = useState("");
  const [adjReason, setAdjReason] = useState<StockAdjustmentReason>("STOCKTAKE_ADJUST");
  const [adjNote, setAdjNote] = useState("");
  const [adjBusy, setAdjBusy] = useState(false);

  // Inline sale price edit
  const [editingPriceId, setEditingPriceId] = useState<number | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState("");
  const [savingPriceId, setSavingPriceId] = useState<number | null>(null);

  // Bulk pricing selection & modal
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<"margin" | "markup" | "fixed">("margin");
  const [bulkValue, setBulkValue] = useState("45");
  const [bulkRound, setBulkRound] = useState("1000");
  const [bulkBusy, setBulkBusy] = useState(false);

  async function refreshInventory(q = search, filter = stockFilter) {
    if (!data && !getCached("inventory:all")) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await listInventory(q, filter, prefs.lowStockThreshold);
      if (!q && filter === "all") {
        setCached("inventory:all", res);
      }
      setData(res);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function refreshAllLedger() {
    if (allMovements.length === 0 && !getCached("inventory:ledger")) {
      setAllLedgerLoading(true);
    }
    try {
      const list = await listStockMovements(null, 200);
      setCached("inventory:ledger", list);
      setAllMovements(list);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setAllLedgerLoading(false);
    }
  }

  async function openSkuHistory(item: InventoryItem) {
    setModalSku(item);
    setModalEditingPrice(false);
    setSkuLedgerLoading(true);
    try {
      setSkuMovements(await listStockMovements(item.variant_id, 120));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSkuLedgerLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshInventory(search, stockFilter);
    }, search ? 160 : 0);
    return () => window.clearTimeout(timer);
  }, [search, stockFilter, prefs.lowStockThreshold]);

  useEffect(() => {
    if (activeTab === "ledger") {
      void refreshAllLedger();
    }
  }, [activeTab]);

  useEffect(() => {
    const onSearch = () => searchRef.current?.focus();
    window.addEventListener("emxinh:search", onSearch);
    return () => {
      window.removeEventListener("emxinh:search", onSearch);
    };
  }, []);

  function reasonLabel(reason: string): string {
    switch (reason) {
      case "IMPORT":
        return t.inventory.reasonImport;
      case "CANCEL_ORDER":
        return t.inventory.reasonCancelOrder;
      case "SALE_OFFLINE":
        return t.inventory.reasonSaleOffline;
      case "RETURN_CUSTOMER":
        return t.inventory.reasonReturn;
      case "SAMPLE_LIVE":
        return t.inventory.reasonSample;
      case "DAMAGED":
        return t.inventory.reasonDamaged;
      case "STOCKTAKE_ADJUST":
        return t.inventory.reasonAdjust;
      default:
        return reason;
    }
  }

  const filteredMovements = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return allMovements;
    return allMovements.filter(
      (m) =>
        m.product_name.toLowerCase().includes(q) ||
        m.color.toLowerCase().includes(q) ||
        m.size.toLowerCase().includes(q) ||
        (m.note ?? "").toLowerCase().includes(q) ||
        reasonLabel(m.reason).toLowerCase().includes(q)
    );
  }, [allMovements, ledgerSearch]);

  const summary = data?.summary;
  const rawItems = data?.items ?? [];

  const items = useMemo(() => {
    const filteredByPrice =
      priceFilter === "unpriced"
        ? rawItems.filter((x) => !x.default_sale_price_vnd || x.default_sale_price_vnd <= 0)
        : priceFilter === "thin_margin"
          ? rawItems.filter((x) => {
              const m = calcMarginPct(x.last_unit_cost_vnd, x.default_sale_price_vnd);
              return m != null && m < 30;
            })
          : rawItems;

    if (!sort) return filteredByPrice;
    const mul = sort.dir === "asc" ? 1 : -1;
    return [...filteredByPrice].sort((a, b) => {
      switch (sort.key) {
        case "product":
          return a.product_name.localeCompare(b.product_name) * mul;
        case "colorSize":
          return `${a.color}/${a.size}`.localeCompare(`${b.color}/${b.size}`) * mul;
        case "stock":
          return (a.stock_qty - b.stock_qty) * mul;
        case "unitCost":
          return ((a.last_unit_cost_vnd ?? 0) - (b.last_unit_cost_vnd ?? 0)) * mul;
        case "salePrice":
          return ((a.default_sale_price_vnd ?? 0) - (b.default_sale_price_vnd ?? 0)) * mul;
        case "margin": {
          const ma = calcMarginPct(a.last_unit_cost_vnd, a.default_sale_price_vnd) ?? -999;
          const mb = calcMarginPct(b.last_unit_cost_vnd, b.default_sale_price_vnd) ?? -999;
          return (ma - mb) * mul;
        }
        case "value":
          return (a.inventory_value_vnd - b.inventory_value_vnd) * mul;
        default:
          return 0;
      }
    });
  }, [rawItems, priceFilter, sort]);

  function openAdjustModal(sku?: InventoryItem) {
    setError(null);
    setNotice(null);
    const target = sku ?? items[0] ?? null;
    setAdjVariantId(target ? target.variant_id : "");
    setAdjMode("set_exact");
    setAdjValue(target ? String(target.stock_qty) : "");
    setAdjReason("STOCKTAKE_ADJUST");
    setAdjNote("");
    setAdjustOpen(true);
  }

  async function handleSubmitAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!adjVariantId) return;
    const parsed = Number.parseInt(adjValue.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setError(lang === "en" ? "Enter a valid integer quantity." : "Vui lòng nhập số nguyên hợp lệ.");
      return;
    }
    setAdjBusy(true);
    setError(null);
    setNotice(null);
    try {
      const mv = await adjustStock({
        variant_id: Number(adjVariantId),
        mode: adjMode,
        value: parsed,
        reason: adjReason,
        note: adjNote.trim() || null,
      });
      setAdjustOpen(false);
      setNotice(null);
      toast.success(
        lang === "en"
          ? `Adjusted ${mv.product_name} (${mv.qty_delta > 0 ? `+${mv.qty_delta}` : mv.qty_delta}).`
          : `Đã điều chỉnh tồn ${mv.product_name} (${mv.qty_delta > 0 ? `+${mv.qty_delta}` : mv.qty_delta}).`
      );
      await refreshInventory(search, stockFilter);
      if (activeTab === "ledger") {
        await refreshAllLedger();
      }
      if (modalSku && modalSku.variant_id === mv.variant_id) {
        const refreshed = await listInventory(search, stockFilter, prefs.lowStockThreshold);
        const updatedSku = refreshed.items.find((x) => x.variant_id === mv.variant_id) ?? null;
        if (updatedSku) setModalSku(updatedSku);
        setSkuMovements(await listStockMovements(mv.variant_id, 120));
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setAdjBusy(false);
    }
  }

  function startInlinePriceEdit(item: InventoryItem) {
    setEditingPriceId(item.variant_id);
    setEditingPriceVal(
      item.default_sale_price_vnd != null && item.default_sale_price_vnd > 0
        ? String(item.default_sale_price_vnd)
        : ""
    );
  }

  async function saveInlinePrice(item: InventoryItem) {
    if (editingPriceId !== item.variant_id) return;
    const parsed = parseVnd(editingPriceVal);
    setEditingPriceId(null);
    if (parsed === (item.default_sale_price_vnd ?? 0)) return;
    setSavingPriceId(item.variant_id);
    setError(null);
    try {
      await updateVariant(item.variant_id, {
        default_sale_price_vnd: parsed,
      });
      if (modalSku && modalSku.variant_id === item.variant_id) {
        setModalSku((prev) =>
          prev
            ? { ...prev, default_sale_price_vnd: parsed > 0 ? parsed : null }
            : null
        );
      }
      setNotice(null);
      toast.success(
        lang === "en"
          ? `Updated sale price for ${item.product_name}.`
          : `Đã cập nhật giá bán cho ${item.product_name}.`
      );
      await refreshInventory(search, stockFilter);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSavingPriceId(null);
    }
  }

  function startModalPriceEdit(item: InventoryItem) {
    setModalPriceVal(
      item.default_sale_price_vnd != null && item.default_sale_price_vnd > 0
        ? String(item.default_sale_price_vnd)
        : ""
    );
    setModalEditingPrice(true);
  }

  async function saveModalPrice(item: InventoryItem) {
    if (!modalEditingPrice) return;
    const trimmed = modalPriceVal.trim();
    const parsed = trimmed ? parseVnd(trimmed) : 0;
    setModalEditingPrice(false);
    if (parsed === (item.default_sale_price_vnd ?? 0)) return;
    setSavingPriceId(item.variant_id);
    setError(null);
    try {
      await updateVariant(item.variant_id, {
        default_sale_price_vnd: parsed,
      });
      setModalSku((prev) =>
        prev && prev.variant_id === item.variant_id
          ? { ...prev, default_sale_price_vnd: parsed > 0 ? parsed : null }
          : prev
      );
      setNotice(null);
      toast.success(
        lang === "en"
          ? `Updated sale price for ${item.product_name}.`
          : `Đã cập nhật giá bán cho ${item.product_name}.`
      );
      await refreshInventory(search, stockFilter);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSavingPriceId(null);
    }
  }

  async function handleBulkPriceSubmit(e: FormEvent) {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    const val = Number.parseFloat(bulkValue.replace(/,/g, "."));
    if (!Number.isFinite(val) || val < 0) {
      setError(lang === "en" ? "Invalid pricing value." : "Giá trị gán giá không hợp lệ.");
      return;
    }
    setBulkBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await bulkUpdateVariantPrices({
        variant_ids: selectedIds,
        mode: bulkMode,
        value: val,
        round_step_vnd: Number.parseInt(bulkRound, 10) || 1,
      });
      setBulkPriceOpen(false);
      setSelectedIds([]);
      setNotice(null);
      toast.success(
        lang === "en"
          ? `Updated sale prices for ${updated} SKU(s).`
          : `Đã gán giá bán hàng loạt cho ${updated} biến thể SKU.`
      );
      await refreshInventory(search, stockFilter);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBulkBusy(false);
    }
  }

  const allVisibleSelected =
    items.length > 0 && items.every((it) => selectedIds.includes(it.variant_id));

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((it) => it.variant_id));
    }
  }

  const adjTargetSku = useMemo(
    () => items.find((x) => x.variant_id === Number(adjVariantId)) ?? modalSku ?? null,
    [items, adjVariantId, modalSku]
  );

  const adjPreviewDelta = useMemo(() => {
    const parsed = Number.parseInt(adjValue.trim(), 10);
    if (!Number.isFinite(parsed) || !adjTargetSku) return null;
    return adjMode === "set_exact" ? parsed - adjTargetSku.stock_qty : parsed;
  }, [adjValue, adjMode, adjTargetSku]);

  const filters: { id: StockFilter; label: string }[] = [
    { id: "all", label: t.inventory.filterAll },
    { id: "in_stock", label: t.inventory.filterInStock },
    {
      id: "low_stock",
      label:
        lang === "en"
          ? `Low (≤${prefs.lowStockThreshold})`
          : `Sắp hết (≤${prefs.lowStockThreshold})`,
    },
    { id: "out_of_stock", label: t.inventory.filterOutOfStock },
  ];

  const modalMargin = modalSku
    ? calcMarginPct(modalSku.last_unit_cost_vnd, modalSku.default_sale_price_vnd)
    : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t.inventory.title}
        subtitle={t.inventory.subtitle}
        actions={
          <>
            <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab("stock")}
                className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-all ${
                  activeTab === "stock"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <Boxes className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{lang === "en" ? "Stock by SKU" : "Tồn kho SKU"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("ledger")}
                className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-all ${
                  activeTab === "ledger"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <History className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{lang === "en" ? "Stock Ledger" : "Sổ cái biến động"}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => openAdjustModal()}
              disabled={items.length === 0}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
            >
              <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{lang === "en" ? "Adjust stock" : "Kiểm kho / Điều chỉnh"}</span>
            </button>
          </>
        }
      />

      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {activeTab === "stock" ? (
        <>
          {/* Unified hairline KPI strip */}
          <StatsStrip
            columns={4}
            items={[
              { label: t.inventory.totalSkus, value: summary?.total_skus ?? 0 },
              { label: t.inventory.totalUnits, value: summary?.total_units ?? 0 },
              {
                label: t.inventory.totalValue,
                value: formatVnd(summary?.total_value_vnd ?? 0),
                valueClassName: "text-accent",
              },
              {
                label: t.inventory.lowAndOut,
                value: `${summary?.low_stock_count ?? 0} / ${summary?.out_of_stock_count ?? 0}`,
              },
            ]}
          />

          {/* Filter & Search Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-8 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
                {filters.map((f) => {
                  const active = stockFilter === f.id && priceFilter === "all";
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setPriceFilter("all");
                        setStockFilter(f.id);
                      }}
                      className={`inline-flex h-full items-center rounded-lg px-2.5 text-xs font-medium transition-all ${
                        active
                          ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "unpriced", vi: "Chưa có giá", en: "Unpriced" },
                    { id: "thin_margin", vi: "Biên < 30%", en: "Margin <30%" },
                  ] as const
                ).map((pf) => {
                  const active = priceFilter === pf.id;
                  return (
                    <button
                      key={pf.id}
                      type="button"
                      onClick={() => {
                        setStockFilter("all");
                        setPriceFilter(active ? "all" : pf.id);
                      }}
                      className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-accent-soft bg-accent-soft text-accent"
                          : "border-border/90 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                      }`}
                    >
                      {lang === "en" ? pf.en : pf.vi}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
                <Input
                  ref={searchRef}
                  uiSize="sm"
                  className="w-56 pl-8"
                  placeholder={t.inventory.searchPlaceholder}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <TableLayoutPicker layout={invLayout} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                {lang === "en"
                  ? "Click a sale price to edit inline, or select SKUs to set prices by margin."
                  : "Bấm trực tiếp vào ô Giá bán để sửa nhanh, hoặc tích chọn nhiều SKU để gán giá theo biên lợi nhuận."}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length === 0 && items.some((x) => !x.default_sale_price_vnd) && (
                <button
                  type="button"
                  onClick={() => {
                    const unpriced = items
                      .filter((x) => !x.default_sale_price_vnd || x.default_sale_price_vnd <= 0)
                      .map((x) => x.variant_id);
                    if (unpriced.length > 0) {
                      setSelectedIds(unpriced);
                      setBulkPriceOpen(true);
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <Percent className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                  <span>
                    {lang === "en" ? "Price unpriced SKUs" : "Gán giá các SKU chưa có giá"}
                  </span>
                </button>
              )}
              {selectedIds.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-foreground tabular-nums">
                    {lang === "en"
                      ? `${selectedIds.length} selected`
                      : `Đã chọn ${selectedIds.length} SKU`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBulkPriceOpen(true)}
                    className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium"
                  >
                    <Percent className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{lang === "en" ? "Bulk set price" : "Gán giá hàng loạt"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-muted hover:text-foreground"
                  >
                    {lang === "en" ? "Clear" : "Bỏ chọn"}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* SKU inventory table */}
          {loading ? (
            <TableSkeleton rows={6} columns={7} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-5 w-5" strokeWidth={1.6} />}
              title={t.inventory.empty}
              action={
                priceFilter !== "all" || stockFilter !== "all" || search ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPriceFilter("all");
                      setStockFilter("all");
                      setSearch("");
                    }}
                    className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                  >
                    {lang === "en" ? "Clear filters" : "Xoá bộ lọc"}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="atelier-sheet max-h-[calc(100vh-310px)] overflow-auto rounded-2xl border border-border/90 bg-surface">
              <table
                style={{ width: `${invLayout.totalWidth + 84}px`, minWidth: "100%" }}
                className="atelier-table table-fixed"
              >
                <colgroup>
                  <col style={{ width: "44px" }} />
                  {invLayout.visibleColumns.map((col) => (
                    <col
                      key={col.key}
                      style={{ width: `${invLayout.widths[col.key] ?? col.defaultWidth}px` }}
                    />
                  ))}
                  <col style={{ width: "40px" }} />
                </colgroup>
                <thead className="sticky top-0 z-10 bg-surface">
                  <tr className="border-b border-border text-xs font-medium text-muted">
                    <th className="w-9 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label={lang === "en" ? "Select all" : "Chọn tất cả"}
                        className="h-3.5 w-3.5 accent-[var(--accent)]"
                      />
                    </th>
                    {invLayout.visibleColumns.map((col) => (
                      <ResizableTh
                        key={col.key}
                        column={col}
                        layout={invLayout}
                        draggingKey={dragCol}
                        onDragKeyChange={setDragCol}
                        sortable
                        sort={sort}
                        onSort={toggleSort}
                        className="px-4 py-3"
                      />
                    ))}
                    <th className="w-9 px-2 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((item) => {
                    const stockTone =
                      item.stock_qty <= 0
                        ? "text-muted"
                        : item.stock_qty <= prefs.lowStockThreshold
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-600 dark:text-emerald-400";
                    const marginPct = calcMarginPct(
                      item.last_unit_cost_vnd,
                      item.default_sale_price_vnd
                    );
                    const marginTone =
                      marginPct == null
                        ? "text-muted"
                        : marginPct >= 45
                          ? "text-emerald-700 dark:text-emerald-400"
                          : marginPct >= 30
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-rose-600 dark:text-rose-400";
                    const checked = selectedIds.includes(item.variant_id);

                    return (
                      <tr
                        key={item.variant_id}
                        onClick={() => void openSkuHistory(item)}
                        title={t.inventory.viewLedger}
                        className={`group/row cursor-pointer transition-colors ${
                          checked ? "bg-accent-soft/50" : "hover:bg-surface-hover"
                        }`}
                      >
                        <td
                          className="px-3 py-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== item.variant_id)
                                  : [...prev, item.variant_id]
                              )
                            }
                            className="h-3.5 w-3.5 accent-[var(--accent)]"
                          />
                        </td>
                        {invLayout.visibleColumns.map((col) => {
                          switch (col.key) {
                            case "product":
                              return (
                                <td key={col.key} className="overflow-hidden px-4 py-3">
                                  <p className="truncate font-medium text-foreground">
                                    {item.product_name}
                                  </p>
                                  {item.category && (
                                    <p className="truncate text-[11px] text-muted">
                                      {item.category}
                                    </p>
                                  )}
                                </td>
                              );
                            case "colorSize":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-subtle">
                                  {[item.color || "—", item.size].join(" / ")}
                                </td>
                              );
                            case "stock":
                              return (
                                <td key={col.key} className={`truncate whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${stockTone}`}>
                                  {item.stock_qty}
                                </td>
                              );
                            case "unitCost":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">
                                  {formatVnd(item.last_unit_cost_vnd)}
                                </td>
                              );
                            case "salePrice":
                              return (
                                <td
                                  key={col.key}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (editingPriceId !== item.variant_id) {
                                      startInlinePriceEdit(item);
                                    }
                                  }}
                                  className={`whitespace-nowrap px-3 py-2 text-right tabular-nums text-foreground ${
                                    editingPriceId !== item.variant_id ? "cursor-pointer" : ""
                                  }`}
                                >
                                  {editingPriceId === item.variant_id ? (
                                    <input
                                      autoFocus
                                      type="text"
                                      inputMode="numeric"
                                      value={editingPriceVal}
                                      onChange={(e) => setEditingPriceVal(e.target.value)}
                                      onBlur={() => void saveInlinePrice(item)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          void saveInlinePrice(item);
                                        } else if (e.key === "Escape") {
                                          e.stopPropagation();
                                          setEditingPriceId(null);
                                        }
                                      }}
                                      placeholder="250000"
                                      className="h-7 w-24 rounded border border-accent bg-surface px-2 text-right font-mono text-xs text-foreground outline-none"
                                    />
                                  ) : (
                                    <span
                                      title={lang === "en" ? "Click to edit sale price" : "Bấm để sửa giá bán"}
                                      className="group/price inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-surface-subtle"
                                    >
                                      <span>
                                        {savingPriceId === item.variant_id
                                          ? "..."
                                          : formatVnd(item.default_sale_price_vnd)}
                                      </span>
                                      <Pencil className="h-3 w-3 text-muted opacity-0 transition-opacity group-hover/price:opacity-100" strokeWidth={1.75} />
                                    </span>
                                  )}
                                </td>
                              );
                            case "margin":
                              return (
                                <td key={col.key} className={`truncate whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${marginTone}`}>
                                  {marginPct != null ? `${marginPct}%` : "—"}
                                </td>
                              );
                            case "value":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-foreground">
                                  {formatVnd(item.inventory_value_vnd)}
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                        <td className="px-2 py-3 text-right">
                          <ChevronRight
                            className="inline h-3.5 w-3.5 text-muted/70 transition-transform duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-foreground"
                            strokeWidth={1.75}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        /* TAB 2: Full Stock Ledger */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full max-w-sm">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                strokeWidth={1.75}
              />
              <Input
                ref={searchRef}
                uiSize="sm"
                className="pl-8"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder={
                  lang === "en"
                    ? "Filter ledger by SKU, reason, note (/)..."
                    : "Lọc sổ cái theo tên SP, lý do, ghi chú (/)..."
                }
              />
            </div>
            <TableLayoutPicker layout={ledgerLayout} />
          </div>

          <div className="atelier-sheet max-h-[calc(100vh-260px)] overflow-auto rounded-2xl border border-border/90 bg-surface">
            <table
              style={{ width: `${ledgerLayout.totalWidth}px`, minWidth: "100%" }}
              className="atelier-table table-fixed"
            >
              <TableColGroup layout={ledgerLayout} />
              <thead className="sticky top-0 z-10 bg-surface">
                <tr className="border-b border-border text-xs font-medium text-muted">
                  {ledgerLayout.visibleColumns.map((col) => (
                    <ResizableTh
                      key={col.key}
                      column={col}
                      layout={ledgerLayout}
                      draggingKey={dragCol}
                      onDragKeyChange={setDragCol}
                      className="px-4 py-3"
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {allLedgerLoading ? (
                  <tr>
                    <td colSpan={ledgerLayout.visibleColumns.length} className="px-4 py-8 text-center text-muted">
                      {t.inventory.loading}
                    </td>
                  </tr>
                ) : filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={ledgerLayout.visibleColumns.length} className="px-4 py-8 text-center text-muted">
                      {t.inventory.ledgerEmpty}
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => {
                    const isIn = m.qty_delta > 0;
                    return (
                      <tr key={m.id} className="hover:bg-surface-hover">
                        {ledgerLayout.visibleColumns.map((col) => {
                          switch (col.key) {
                            case "time":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 tabular-nums text-muted">
                                  {formatTimestamp(m.created_at, lang)}
                                </td>
                              );
                            case "product":
                              return (
                                <td key={col.key} className="overflow-hidden px-4 py-3">
                                  <span className="font-medium text-foreground">
                                    {m.product_name}
                                  </span>{" "}
                                  <span className="text-muted">
                                    ({m.color || "—"} / {m.size})
                                  </span>
                                </td>
                              );
                            case "reason":
                              return (
                                <td key={col.key} className="whitespace-nowrap px-4 py-3">
                                  <StatusDot tone={isIn ? "success" : "danger"}>
                                    {reasonLabel(m.reason)}
                                  </StatusDot>
                                </td>
                              );
                            case "delta":
                              return (
                                <td
                                  key={col.key}
                                  className={`truncate whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                                    isIn
                                      ? "text-emerald-700 dark:text-emerald-400"
                                      : "text-rose-600 dark:text-rose-400"
                                  }`}
                                >
                                  {isIn ? `+${m.qty_delta}` : m.qty_delta}
                                </td>
                              );
                            case "unitCost":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">
                                  {formatVnd(m.unit_cost_vnd)}
                                </td>
                              );
                            case "ref":
                              return (
                                <td key={col.key} title={m.note ?? undefined} className="truncate px-4 py-3 text-muted">
                                  {m.note || (m.ref_type ? `${m.ref_type} #${m.ref_id}` : "—")}
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SKU Inspector & Stock History Modal */}
      <Modal
        open={modalSku != null}
        onClose={() => {
          setModalSku(null);
          setModalEditingPrice(false);
        }}
        size="xl"
        bodyClassName="p-0"
        title={modalSku?.product_name}
        headerActions={
          modalSku ? (
            <button
              type="button"
              onClick={() => openAdjustModal(modalSku)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{lang === "en" ? "Adjust stock" : "Điều chỉnh tồn"}</span>
            </button>
          ) : undefined
        }
        subtitle={
          modalSku ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{modalSku.color || "—"}</span>
              <span className="text-border-strong">/</span>
              <span>{modalSku.size}</span>
              {modalSku.sku_code && (
                <>
                  <span className="text-border-strong">·</span>
                  <span className="font-mono text-[11px]">{modalSku.sku_code}</span>
                </>
              )}
            </span>
          ) : undefined
        }
      >
        {modalSku && (() => {
          const totalIn = skuMovements
            .filter((m) => m.qty_delta > 0)
            .reduce((s, m) => s + m.qty_delta, 0);
          const totalOut = skuMovements
            .filter((m) => m.qty_delta < 0)
            .reduce((s, m) => s + Math.abs(m.qty_delta), 0);
          const stockTone =
            modalSku.stock_qty <= 0
              ? "text-muted"
              : modalSku.stock_qty <= prefs.lowStockThreshold
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400";
          const marginTone =
            modalMargin == null
              ? "neutral"
              : modalMargin >= 45
                ? "success"
                : modalMargin >= 30
                  ? "warning"
                  : "danger";
          const marginLabel =
            modalMargin == null
              ? lang === "en"
                ? "Unpriced"
                : "Chưa đặt giá"
              : modalMargin >= 45
                ? lang === "en"
                  ? "Healthy"
                  : "Tốt"
                : modalMargin >= 30
                  ? lang === "en"
                    ? "Watch"
                    : "Trung bình"
                  : lang === "en"
                    ? "Low margin"
                    : "Biên thấp";
          const stockValue =
            modalSku.last_unit_cost_vnd != null
              ? modalSku.stock_qty * modalSku.last_unit_cost_vnd
              : null;

          return (
            <div>
              {/* Structured 4-column Studio KPI Strip */}
              <dl className="grid grid-cols-2 divide-y divide-border/75 border-b border-border/80 bg-surface-subtle/35 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {lang === "en" ? "In stock" : "Tồn khả dụng"}
                  </dt>
                  <dd className={`mt-1 text-xl font-semibold tabular-nums ${stockTone}`}>
                    {modalSku.stock_qty}
                  </dd>
                  <p className="mt-0.5 truncate text-[11px] tabular-nums text-muted">
                    {stockValue != null
                      ? `${lang === "en" ? "Value" : "Tổng vốn"} ${formatVnd(stockValue)}`
                      : "—"}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {lang === "en" ? "Last unit cost" : "Giá vốn gần nhất"}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {formatVnd(modalSku.last_unit_cost_vnd)}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {lang === "en" ? "Per unit landed" : "Vốn thực / cái"}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {lang === "en" ? "Retail price" : "Giá bán lẻ"}
                  </dt>
                  <dd className="mt-1">
                    {modalEditingPrice ? (
                      <input
                        autoFocus
                        type="text"
                        inputMode="numeric"
                        value={modalPriceVal}
                        onChange={(e) => setModalPriceVal(e.target.value)}
                        onBlur={() => void saveModalPrice(modalSku)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void saveModalPrice(modalSku);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            e.stopPropagation();
                            setModalEditingPrice(false);
                          }
                        }}
                        placeholder="0"
                        className="h-8 w-full max-w-[140px] rounded-lg border border-accent bg-surface px-2.5 text-sm font-semibold tabular-nums text-foreground outline-none ring-2 ring-accent/15"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={savingPriceId === modalSku.variant_id}
                        onClick={() => startModalPriceEdit(modalSku)}
                        className="group/mp inline-flex items-center gap-1.5 rounded-lg text-left transition-colors hover:text-accent"
                      >
                        <span
                          className={`text-xl font-semibold tabular-nums ${
                            modalSku.default_sale_price_vnd != null &&
                            modalSku.default_sale_price_vnd > 0
                              ? "text-foreground group-hover/mp:text-accent"
                              : "text-accent"
                          }`}
                        >
                          {modalSku.default_sale_price_vnd != null &&
                          modalSku.default_sale_price_vnd > 0
                            ? formatVnd(modalSku.default_sale_price_vnd)
                            : lang === "en"
                              ? "Set price"
                              : "Đặt giá"}
                        </span>
                        <Pencil
                          className="h-3.5 w-3.5 text-muted opacity-60 transition-opacity group-hover/mp:opacity-100"
                          strokeWidth={1.75}
                        />
                      </button>
                    )}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {lang === "en" ? "Click to edit" : "Bấm để sửa nhanh"}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {lang === "en" ? "Gross margin" : "Biên lợi nhuận"}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {modalMargin != null ? `${modalMargin}%` : "—"}
                  </dd>
                  <div className="mt-0.5">
                    <StatusDot tone={marginTone}>{marginLabel}</StatusDot>
                  </div>
                </div>
              </dl>

              {/* Flush Movement History Section */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 px-6 py-3.5">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-accent" strokeWidth={1.75} />
                  <h4 className="font-display text-[15px] font-medium text-foreground">
                    {lang === "en" ? "Stock movement history" : "Lịch sử nhập – xuất kho"}
                  </h4>
                  <span className="text-xs tabular-nums text-muted">
                    ({skuMovements.length})
                  </span>
                </div>
                {skuMovements.length > 0 && (
                  <div className="flex items-center gap-3 text-xs tabular-nums text-muted">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{totalIn} {lang === "en" ? "in" : "nhập"}
                    </span>
                    <span>·</span>
                    <span className={totalOut > 0 ? "text-rose-600 dark:text-rose-400" : ""}>
                      -{totalOut} {lang === "en" ? "out" : "xuất"}
                    </span>
                  </div>
                )}
              </div>

              {skuLedgerLoading ? (
                <p className="py-12 text-center text-xs text-muted">
                  {t.inventory.loading}
                </p>
              ) : skuMovements.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted">
                  {t.inventory.ledgerEmpty}
                </p>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <table className="atelier-table-sm">
                    <thead>
                      <tr>
                        <th className="pl-6!">{t.inventory.colTime}</th>
                        <th>{t.inventory.colReason}</th>
                        <th className="text-right">{t.inventory.colDelta}</th>
                        <th className="text-right">{t.inventory.colUnitCost}</th>
                        <th className="pr-6!">{t.inventory.colRef}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {skuMovements.map((m) => {
                        const isIn = m.qty_delta > 0;
                        return (
                          <tr key={m.id}>
                            <td className="whitespace-nowrap pl-6! tabular-nums text-muted">
                              {formatTimestamp(m.created_at, lang)}
                            </td>
                            <td className="whitespace-nowrap">
                              <StatusDot tone={isIn ? "success" : "danger"}>
                                {reasonLabel(m.reason)}
                              </StatusDot>
                            </td>
                            <td
                              className={`whitespace-nowrap text-right font-semibold tabular-nums ${
                                isIn
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {isIn ? `+${m.qty_delta}` : m.qty_delta}
                            </td>
                            <td className="whitespace-nowrap text-right tabular-nums text-muted">
                              {formatVnd(m.unit_cost_vnd)}
                            </td>
                            <td className="pr-6! text-subtle">
                              {m.note || (m.ref_type ? `${m.ref_type} #${m.ref_id}` : "—")}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Manual Stock Adjustment / Stocktake Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        size="md"
        title={lang === "en" ? "Stocktake & Stock Adjustment" : "Kiểm kho & Điều chỉnh tồn"}
        subtitle={
          lang === "en"
            ? "Record physical stock count, customer returns, live samples, or damaged items."
            : "Cập nhật tồn thực tế, ghi nhận khách đổi/trả, hàng mẫu live hoặc hàng lỗi."
        }
      >
        <form onSubmit={handleSubmitAdjustment} className="space-y-4">
          <div className="flex flex-col gap-1.5 text-xs">
            <span className="h-4 font-medium text-subtle">
              {lang === "en" ? "Product / SKU" : "Sản phẩm / SKU"}
            </span>
            <Select
              value={adjVariantId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setAdjVariantId(nextId);
                const found = items.find((x) => x.variant_id === nextId);
                if (found && adjMode === "set_exact") {
                  setAdjValue(String(found.stock_qty));
                }
              }}
            >
              {items.map((it) => (
                <option key={it.variant_id} value={it.variant_id}>
                  {it.product_name} ({it.color || "—"} / {it.size}) — Tồn {it.stock_qty}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Reason" : "Lý do điều chỉnh"}
              </span>
              <Select
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value as StockAdjustmentReason)}
              >
                <option value="STOCKTAKE_ADJUST">{t.inventory.reasonAdjust}</option>
                <option value="RETURN_CUSTOMER">{t.inventory.reasonReturn}</option>
                <option value="SAMPLE_LIVE">{t.inventory.reasonSample}</option>
                <option value="DAMAGED">{t.inventory.reasonDamaged}</option>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Mode" : "Cách nhập"}
              </span>
              <Select
                value={adjMode}
                onChange={(e) => {
                  const nextMode = e.target.value as "set_exact" | "delta";
                  setAdjMode(nextMode);
                  if (nextMode === "set_exact" && adjTargetSku) {
                    setAdjValue(String(adjTargetSku.stock_qty));
                  } else {
                    setAdjValue("-1");
                  }
                }}
              >
                <option value="set_exact">
                  {lang === "en" ? "Set exact stock count" : "Đặt lại số tồn thực tế"}
                </option>
                <option value="delta">
                  {lang === "en" ? "Add / Subtract (+/-)" : "Cộng / Trừ số lượng (+/-)"}
                </option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {adjMode === "set_exact"
                  ? lang === "en"
                    ? "Counted stock"
                    : "Số lượng kiểm đếm thực tế"
                  : lang === "en"
                    ? "Change (e.g. +2 or -1)"
                    : "Thay đổi (vd: +2 hoặc -1)"}
              </span>
              <Input
                type="number"
                required
                value={adjValue}
                onChange={(e) => setAdjValue(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Note (optional)" : "Ghi chú (tuỳ chọn)"}
              </span>
              <Input
                type="text"
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder={lang === "en" ? "e.g., Live sample" : "VD: Lấy mẫu livestream tối nay"}
              />
            </div>
          </div>

          {adjTargetSku && adjPreviewDelta != null && (
            <div className="flex items-center justify-between rounded-xl border border-border/80 bg-surface-subtle/60 px-4 py-3 text-xs tabular-nums">
              <span className="text-muted">
                {lang === "en" ? "Stock change preview" : "Dự kiến biến động tồn"}
              </span>
              <span className="font-semibold text-foreground">
                {adjTargetSku.stock_qty} → {adjTargetSku.stock_qty + adjPreviewDelta}{" "}
                <span
                  className={
                    adjPreviewDelta > 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : adjPreviewDelta < 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-muted"
                  }
                >
                  ({adjPreviewDelta > 0 ? `+${adjPreviewDelta}` : adjPreviewDelta})
                </span>
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-border/80 pt-4">
            <button
              type="button"
              onClick={() => setAdjustOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Cancel" : "Huỷ"}
            </button>
            <button
              type="submit"
              disabled={adjBusy || !adjVariantId}
              className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
            >
              {adjBusy
                ? lang === "en"
                  ? "Saving..."
                  : "Đang lưu..."
                : lang === "en"
                  ? "Apply adjustment"
                  : "Lưu điều chỉnh"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Set Sale Prices Modal */}
      <Modal
        open={bulkPriceOpen}
        onClose={() => setBulkPriceOpen(false)}
        size="md"
        title={lang === "en" ? "Bulk Set Retail Prices" : "Gán giá bán hàng loạt"}
        subtitle={
          lang === "en"
            ? `Applies to ${selectedIds.length} selected SKU(s).`
            : `Áp dụng cho ${selectedIds.length} biến thể SKU đang chọn.`
        }
      >
        <form onSubmit={handleBulkPriceSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Pricing rule" : "Cách tính giá"}
              </span>
              <Select
                value={bulkMode}
                onChange={(e) => {
                  const next = e.target.value as "margin" | "markup" | "fixed";
                  setBulkMode(next);
                  setBulkValue(next === "margin" ? "45" : next === "markup" ? "80" : "250000");
                }}
              >
                <option value="margin">
                  {lang === "en" ? "Target profit margin (%)" : "Theo biên lợi nhuận mục tiêu (%)"}
                </option>
                <option value="markup">
                  {lang === "en" ? "Markup over cost (%)" : "Cộng % lên giá vốn"}
                </option>
                <option value="fixed">
                  {lang === "en" ? "Fixed retail price (₫)" : "Gán đồng giá cố định (₫)"}
                </option>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {bulkMode === "fixed"
                  ? lang === "en"
                    ? "Price (₫)"
                    : "Giá bán (₫)"
                  : lang === "en"
                    ? "Percentage (%)"
                    : "Tỷ lệ (%)"}
              </span>
              <Input
                type="number"
                step="any"
                required
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 text-xs">
            <span className="h-4 font-medium text-subtle">
              {lang === "en" ? "Round price to" : "Làm tròn giá bán"}
            </span>
            <Select value={bulkRound} onChange={(e) => setBulkRound(e.target.value)}>
              <option value="1000">{lang === "en" ? "Nearest 1,000 ₫" : "Làm tròn 1.000 ₫"}</option>
              <option value="5000">{lang === "en" ? "Nearest 5,000 ₫" : "Làm tròn 5.000 ₫"}</option>
              <option value="10000">{lang === "en" ? "Nearest 10,000 ₫" : "Làm tròn 10.000 ₫"}</option>
              <option value="1">{lang === "en" ? "Exact (no rounding)" : "Giữ chính xác (không làm tròn)"}</option>
            </Select>
          </div>

          <p className="text-[11px] text-muted">
            {bulkMode === "margin"
              ? lang === "en"
                ? "Formula: Price = Unit Cost / (1 − Margin%). SKUs without unit cost are skipped safely."
                : "Công thức: Giá bán = Giá vốn / (1 − Biên%). Các SKU chưa có giá vốn sẽ được bỏ qua an toàn."
              : bulkMode === "markup"
                ? lang === "en"
                  ? "Formula: Price = Unit Cost × (1 + Markup%)."
                  : "Công thức: Giá bán = Giá vốn × (1 + % Cộng thêm)."
                : lang === "en"
                  ? "All selected SKUs will receive this exact default sale price."
                  : "Tất cả SKU đang chọn sẽ được gán mức giá bán mặc định này."}
          </p>

          <div className="flex justify-end gap-2 border-t border-border/80 pt-4">
            <button
              type="button"
              onClick={() => setBulkPriceOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Cancel" : "Huỷ"}
            </button>
            <button
              type="submit"
              disabled={bulkBusy}
              className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
            >
              {bulkBusy
                ? lang === "en"
                  ? "Updating..."
                  : "Đang cập nhật..."
                : lang === "en"
                  ? "Apply prices"
                  : "Áp dụng giá bán"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
