import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  History,
  Info,
  Search,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
} from "@/components/ui/TableControls";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import { extractErrorMessage, formatVnd } from "@/lib/format";
import {
  InventoryItem,
  InventoryResponse,
  StockFilter,
  StockMovementView,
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
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<"stock" | "ledger">("stock");
  const [dragCol, setDragCol] = useState<string | null>(null);

  const invColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "product", label: t.inventory.colProduct, defaultWidth: 250, minWidth: 150, locked: true },
      { key: "colorSize", label: t.inventory.colColorSize, defaultWidth: 135, minWidth: 95 },
      { key: "stock", label: t.inventory.colStock, defaultWidth: 88, minWidth: 72, align: "right" },
      { key: "unitCost", label: t.inventory.colUnitCost, defaultWidth: 130, minWidth: 100, align: "right" },
      { key: "salePrice", label: t.inventory.colSalePrice, defaultWidth: 130, minWidth: 100, align: "right" },
      { key: "margin", label: lang === "en" ? "Margin" : "Biên LN", defaultWidth: 96, minWidth: 78, align: "right" },
      { key: "value", label: t.inventory.colValue, defaultWidth: 140, minWidth: 105, align: "right" },
      { key: "ledger", label: t.inventory.colLedger, defaultWidth: 125, minWidth: 110, align: "right" },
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

  const [data, setData] = useState<InventoryResponse | null>(null);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Full ledger tab state
  const [allMovements, setAllMovements] = useState<StockMovementView[]>([]);
  const [allLedgerLoading, setAllLedgerLoading] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");

  // Per-SKU history pop-up modal state
  const [modalSku, setModalSku] = useState<InventoryItem | null>(null);
  const [skuMovements, setSkuMovements] = useState<StockMovementView[]>([]);
  const [skuLedgerLoading, setSkuLedgerLoading] = useState(false);

  async function refreshInventory(q = search, filter = stockFilter) {
    setLoading(true);
    setError(null);
    try {
      setData(await listInventory(q, filter, prefs.lowStockThreshold));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function refreshAllLedger() {
    setAllLedgerLoading(true);
    try {
      setAllMovements(await listStockMovements(null, 200));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setAllLedgerLoading(false);
    }
  }

  async function openSkuHistory(item: InventoryItem) {
    setModalSku(item);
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
    void refreshInventory(search, stockFilter);
  }, [stockFilter, prefs.lowStockThreshold]);

  useEffect(() => {
    if (activeTab === "ledger") {
      void refreshAllLedger();
    }
  }, [activeTab]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && modalSku) {
        setModalSku(null);
      }
    }
    const onSearch = () => searchRef.current?.focus();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("emxinh:search", onSearch);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("emxinh:search", onSearch);
    };
  }, [modalSku]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void refreshInventory(search, stockFilter);
  }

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
  const items = data?.items ?? [];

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
    <div className="space-y-5">
      {/* Header + 2-Tab Switcher matching BatchesView exactly */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.inventory.title}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {t.inventory.subtitle}
          </p>
        </div>

        <div className="inline-flex h-9 items-center rounded-md border border-border bg-surface-subtle p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("stock")}
            className={`inline-flex h-full items-center gap-1.5 rounded-[5px] px-3 text-xs font-medium transition-colors ${
              activeTab === "stock"
                ? "bg-surface text-foreground shadow-2xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            <Boxes className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{lang === "en" ? "Stock by SKU" : "Tồn kho SKU"}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ledger")}
            className={`inline-flex h-full items-center gap-1.5 rounded-[5px] px-3 text-xs font-medium transition-colors ${
              activeTab === "ledger"
                ? "bg-surface text-foreground shadow-2xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            <History className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{lang === "en" ? "Stock Ledger" : "Sổ cái biến động"}</span>
          </button>
        </div>
      </header>

      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      {activeTab === "stock" ? (
        <>
          {/* Reconciled totals matching active filter */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface p-4">
              <dt className="text-xs text-muted">
                {t.inventory.totalSkus}
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {summary?.total_skus ?? 0}
              </dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <dt className="text-xs text-muted">
                {t.inventory.totalUnits}
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {summary?.total_units ?? 0}
              </dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <dt className="text-xs text-muted">
                {t.inventory.totalValue}
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-accent">
                {formatVnd(summary?.total_value_vnd ?? 0)}
              </dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <dt className="text-xs text-muted">
                {t.inventory.lowAndOut}
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {summary?.low_stock_count ?? 0} / {summary?.out_of_stock_count ?? 0}
              </dd>
            </div>
          </dl>

          {/* Filter & Search Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {filters.map((f) => {
                const active = stockFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStockFilter(f.id)}
                    className={`inline-flex h-8 items-center rounded-md px-3 text-xs font-medium transition-colors ${
                      active
                        ? "bg-foreground text-background"
                        : "border border-border bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                    strokeWidth={1.75}
                  />
                  <Input
                    ref={searchRef}
                    uiSize="sm"
                    className="w-52 pl-8"
                    placeholder={t.inventory.searchPlaceholder}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                >
                  {t.products.searchBtn}
                </button>
              </form>
              <TableLayoutPicker layout={invLayout} />
            </div>
          </div>

          <p className="inline-flex items-center gap-1.5 text-xs text-muted">
            <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>{t.inventory.hintReceive}</span>
          </p>

          {/* SKU inventory table */}
          {loading ? (
            <p className="py-8 text-sm text-muted">
              {t.inventory.loading}
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-10 text-center text-sm text-muted">
              {t.inventory.empty}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table
                style={{ width: `${invLayout.totalWidth}px`, minWidth: "100%" }}
                className="table-fixed border-collapse text-left text-sm"
              >
                <TableColGroup layout={invLayout} />
                <thead>
                  <tr className="border-b border-border text-xs text-muted">
                    {invLayout.visibleColumns.map((col) => (
                      <ResizableTh
                        key={col.key}
                        column={col}
                        layout={invLayout}
                        draggingKey={dragCol}
                        onDragKeyChange={setDragCol}
                        className="px-4 py-3"
                      />
                    ))}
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

                    return (
                      <tr
                        key={item.variant_id}
                        className="transition-colors hover:bg-surface-hover"
                      >
                        {invLayout.visibleColumns.map((col) => {
                          switch (col.key) {
                            case "product":
                              return (
                                <td key={col.key} className="overflow-hidden px-3.5 py-2.5">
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
                                <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-subtle">
                                  {[item.color || "—", item.size].join(" / ")}
                                </td>
                              );
                            case "stock":
                              return (
                                <td key={col.key} className={`truncate whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums ${stockTone}`}>
                                  {item.stock_qty}
                                </td>
                              );
                            case "unitCost":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-muted">
                                  {formatVnd(item.last_unit_cost_vnd)}
                                </td>
                              );
                            case "salePrice":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                                  {formatVnd(item.default_sale_price_vnd)}
                                </td>
                              );
                            case "margin":
                              return (
                                <td key={col.key} className={`truncate whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums ${marginTone}`}>
                                  {marginPct != null ? `${marginPct}%` : "—"}
                                </td>
                              );
                            case "value":
                              return (
                                <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right font-medium tabular-nums text-foreground">
                                  {formatVnd(item.inventory_value_vnd)}
                                </td>
                              );
                            case "ledger":
                              return (
                                <td key={col.key} className="whitespace-nowrap px-3.5 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => void openSkuHistory(item)}
                                    className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground"
                                  >
                                    <History className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    <span>{t.inventory.viewLedger}</span>
                                  </button>
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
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

          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table
              style={{ width: `${ledgerLayout.totalWidth}px`, minWidth: "100%" }}
              className="table-fixed border-collapse text-left text-sm"
            >
              <TableColGroup layout={ledgerLayout} />
              <thead>
                <tr className="border-b border-border text-xs text-muted">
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
                                <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 tabular-nums text-muted">
                                  {formatTimestamp(m.created_at, lang)}
                                </td>
                              );
                            case "product":
                              return (
                                <td key={col.key} className="overflow-hidden px-3.5 py-2.5">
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
                                <td key={col.key} className="whitespace-nowrap px-3.5 py-2.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                      isIn
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                                        : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                                    }`}
                                  >
                                    {isIn ? (
                                      <ArrowDownLeft className="h-3 w-3" strokeWidth={2} />
                                    ) : (
                                      <ArrowUpRight className="h-3 w-3" strokeWidth={2} />
                                    )}
                                    {reasonLabel(m.reason)}
                                  </span>
                                </td>
                              );
                            case "delta":
                              return (
                                <td
                                  key={col.key}
                                  className={`truncate whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums ${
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
                                <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-muted">
                                  {formatVnd(m.unit_cost_vnd)}
                                </td>
                              );
                            case "ref":
                              return (
                                <td key={col.key} title={m.note ?? undefined} className="truncate px-3.5 py-2.5 text-muted">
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

      {/* SKU History Pop-up Modal */}
      {modalSku && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onMouseDown={() => setModalSku(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
          >
            <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  {modalSku.product_name}
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  {[modalSku.color || "—", modalSku.size].join(" / ")} ·{" "}
                  {lang === "en" ? "In stock" : "Tồn"}:{" "}
                  <strong className="tabular-nums text-foreground">
                    {modalSku.stock_qty}
                  </strong>{" "}
                  · {lang === "en" ? "Cost" : "Vốn"}:{" "}
                  <span className="tabular-nums">{formatVnd(modalSku.last_unit_cost_vnd)}</span> ·{" "}
                  {lang === "en" ? "Price" : "Giá bán"}:{" "}
                  <span className="tabular-nums">{formatVnd(modalSku.default_sale_price_vnd)}</span>
                  {modalMargin != null && (
                    <span>
                      {" "}
                      · {lang === "en" ? "Margin" : "Biên LN"}:{" "}
                      <strong className="tabular-nums">{modalMargin}%</strong>
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalSku(null)}
                aria-label="Close"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto p-5">
              {skuLedgerLoading ? (
                <p className="py-8 text-center text-xs text-muted">{t.inventory.loading}</p>
              ) : skuMovements.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">
                  {t.inventory.ledgerEmpty}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle/70 text-[11px] text-muted">
                        <th className="px-3 py-2">{t.inventory.colTime}</th>
                        <th className="px-3 py-2">{t.inventory.colReason}</th>
                        <th className="px-3 py-2 text-right">{t.inventory.colDelta}</th>
                        <th className="px-3 py-2 text-right">{t.inventory.colUnitCost}</th>
                        <th className="px-3 py-2">{t.inventory.colRef}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {skuMovements.map((m) => {
                        const isIn = m.qty_delta > 0;
                        return (
                          <tr key={m.id}>
                            <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                              {formatTimestamp(m.created_at, lang)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 font-medium text-foreground">
                              {reasonLabel(m.reason)}
                            </td>
                            <td
                              className={`whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums ${
                                isIn
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {isIn ? `+${m.qty_delta}` : m.qty_delta}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted">
                              {formatVnd(m.unit_cost_vnd)}
                            </td>
                            <td className="px-3 py-2 text-muted">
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
          </div>
        </div>
      )}
    </div>
  );
}
