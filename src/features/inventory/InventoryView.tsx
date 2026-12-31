import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  History,
  Info,
  Search,
  X,
} from "lucide-react";
import { ColumnPicker } from "@/components/ui/ColumnPicker";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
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

export function InventoryView() {
  const { t, lang } = useI18n();
  const { prefs, isColumnVisible } = usePreferences();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [data, setData] = useState<InventoryResponse | null>(null);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSku, setSelectedSku] = useState<InventoryItem | null>(null);
  const [movements, setMovements] = useState<StockMovementView[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);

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

  async function refreshLedger(variantId: number | null) {
    setLedgerLoading(true);
    try {
      setMovements(await listStockMovements(variantId, 80));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLedgerLoading(false);
    }
  }

  useEffect(() => {
    void refreshInventory("", "all");
    void refreshLedger(null);
  }, []);

  useEffect(() => {
    void refreshInventory(search, stockFilter);
  }, [stockFilter, prefs.lowStockThreshold]);

  useEffect(() => {
    function onSearch() {
      searchRef.current?.focus();
    }
    window.addEventListener("emxinh:search", onSearch);
    return () => window.removeEventListener("emxinh:search", onSearch);
  }, []);

  useEffect(() => {
    void refreshLedger(selectedSku ? selectedSku.variant_id : null);
  }, [selectedSku]);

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

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void refreshInventory(search, stockFilter);
  }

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

  const invColVis = (key: string) => isColumnVisible("inventory_table", key);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
            {t.inventory.title}
          </h2>
          <p className="mt-1 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.subtitle}
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c847b]"
              strokeWidth={1.75}
            />
            <input
              ref={searchRef}
              className="w-60 rounded-lg border border-[#dbd4cc] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1f1d1b] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee]"
              placeholder={t.inventory.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="rounded-lg border border-[#dbd4cc] bg-white px-3 py-1.5 text-sm font-medium text-[#3b3632] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:bg-[#1a1917] dark:text-[#d6d0c9] dark:hover:bg-[#24221f]"
          >
            {t.products.searchBtn}
          </button>
        </form>
      </header>

      {/* Reconciled totals matching active filter */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.totalSkus}
          </dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.total_skus ?? 0}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.totalUnits}
          </dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.total_units ?? 0}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.totalValue}
          </dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-[#9f3b49] dark:text-[#e68a98]">
            {formatVnd(summary?.total_value_vnd ?? 0)}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.lowAndOut}
          </dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.low_stock_count ?? 0} / {summary?.out_of_stock_count ?? 0}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filters.map((f) => {
            const active = stockFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStockFilter(f.id)}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-[#1f1d1b] text-white dark:bg-[#f5f2ee] dark:text-[#121110]"
                    : "border border-[#e0d9d0] bg-white text-[#5e5750] hover:bg-[#f5f2ee] dark:border-[#2f2b27] dark:bg-[#1a1917] dark:text-[#a8a097] dark:hover:bg-[#24221f]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3">
          <p className="inline-flex items-center gap-1.5 text-xs text-[#6f6861] dark:text-[#9c948b]">
            <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>{t.inventory.hintReceive}</span>
          </p>
          <ColumnPicker
            tableId="inventory_table"
            buttonLabel={lang === "en" ? "Columns" : "Ẩn/hiện cột"}
            columns={[
              { key: "colorSize", label: t.inventory.colColorSize },
              { key: "unitCost", label: t.inventory.colUnitCost },
              { key: "salePrice", label: t.inventory.colSalePrice },
              { key: "value", label: t.inventory.colValue },
            ]}
          />
        </div>
      </div>

      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      {/* SKU inventory table */}
      {loading ? (
        <p className="py-8 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.inventory.loading}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-10 text-center text-sm text-[#6f6861] dark:border-[#2b2825] dark:bg-[#1a1917] dark:text-[#9c948b]">
          {t.inventory.empty}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#e7e2dc] bg-white dark:border-[#2b2825] dark:bg-[#1a1917]">
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#e7e2dc] text-xs text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                <th className="px-4 py-3 font-medium">{t.inventory.colProduct}</th>
                {invColVis("colorSize") && <th className="px-4 py-3 font-medium">{t.inventory.colColorSize}</th>}
                <th className="px-4 py-3 text-right font-medium">{t.inventory.colStock}</th>
                {invColVis("unitCost") && <th className="px-4 py-3 text-right font-medium">{t.inventory.colUnitCost}</th>}
                {invColVis("salePrice") && <th className="px-4 py-3 text-right font-medium">{t.inventory.colSalePrice}</th>}
                {invColVis("value") && <th className="px-4 py-3 text-right font-medium">{t.inventory.colValue}</th>}
                <th className="px-4 py-3 text-right font-medium">{t.inventory.colLedger}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
              {items.map((item) => {
                const isSelected = selectedSku?.variant_id === item.variant_id;
                const stockTone =
                  item.stock_qty <= 0
                    ? "text-stone-400 dark:text-stone-500"
                    : item.stock_qty <= prefs.lowStockThreshold
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-emerald-700 dark:text-emerald-300";

                return (
                  <tr
                    key={item.variant_id}
                    onClick={() =>
                      setSelectedSku(isSelected ? null : item)
                    }
                    className={`cursor-pointer transition ${
                      isSelected
                        ? "bg-accent-soft"
                        : "hover:bg-[#faf7f4] dark:hover:bg-[#22201d]"
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                        {item.product_name}
                      </p>
                      {item.category && (
                        <p className="text-xs text-[#756d65] dark:text-[#9c948b]">
                          {item.category}
                        </p>
                      )}
                    </td>
                    {invColVis("colorSize") && (
                      <td className="px-4 py-2.5 text-[#5e5750] dark:text-[#b5aea6]">
                        {[item.color || "—", item.size].join(" / ")}
                      </td>
                    )}
                    <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${stockTone}`}>
                      {item.stock_qty}
                    </td>
                    {invColVis("unitCost") && (
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#5e5750] dark:text-[#a8a097]">
                        {formatVnd(item.last_unit_cost_vnd)}
                      </td>
                    )}
                    {invColVis("salePrice") && (
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#5e5750] dark:text-[#a8a097]">
                        {formatVnd(item.default_sale_price_vnd)}
                      </td>
                    )}
                    {invColVis("value") && (
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                        {formatVnd(item.inventory_value_vnd)}
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
                        <History className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {t.inventory.viewLedger}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Immutable stock ledger (evidence panel) */}
      <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
              {selectedSku
                ? t.inventory.ledgerTitleSku(
                    `${selectedSku.product_name} (${selectedSku.color || "—"} / ${selectedSku.size})`
                  )
                : t.inventory.ledgerTitleAll}
            </h3>
          </div>
          {selectedSku && (
            <button
              type="button"
              onClick={() => setSelectedSku(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] px-2.5 py-1 text-xs font-medium text-[#4a4540] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.inventory.showAllLedger}
            </button>
          )}
        </div>

        {ledgerLoading ? (
          <p className="mt-4 text-xs text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.loading}
          </p>
        ) : movements.length === 0 ? (
          <p className="mt-4 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {t.inventory.ledgerEmpty}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e7e2dc] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                  <th className="py-2 pr-3 font-medium">{t.inventory.colTime}</th>
                  <th className="py-2 pr-3 font-medium">{t.inventory.colProduct}</th>
                  <th className="py-2 pr-3 font-medium">{t.inventory.colReason}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.inventory.colDelta}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.inventory.colUnitCost}</th>
                  <th className="py-2 font-medium">{t.inventory.colRef}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                {movements.map((m) => {
                  const isIn = m.qty_delta > 0;
                  return (
                    <tr key={m.id}>
                      <td className="py-2 pr-3 tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                        {formatTimestamp(m.created_at, lang)}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                          {m.product_name}
                        </span>{" "}
                        <span className="text-[#6f6861] dark:text-[#9c948b]">
                          ({m.color || "—"} / {m.size})
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-[#4a4540] dark:text-[#c7c0b8]">
                        {reasonLabel(m.reason)}
                      </td>
                      <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            isIn
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {isIn ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" strokeWidth={2} />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
                          )}
                          {isIn ? `+${m.qty_delta}` : m.qty_delta}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                        {formatVnd(m.unit_cost_vnd)}
                      </td>
                      <td className="py-2 text-[#6f6861] dark:text-[#9c948b]">
                        {m.note || (m.ref_id ? `${m.ref_type ?? ""} #${m.ref_id}` : "—")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
