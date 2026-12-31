import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { InventoryItem, listInventory } from "@/features/inventory/api";
import { useI18n } from "@/lib/i18n";
import { extractErrorMessage, formatVnd, parseVnd } from "@/lib/format";
import {
  SaleOrderDetail,
  SalesListResponse,
  SalesStatusFilter,
  createSale,
  getSaleDetail,
  listSales,
  voidSale,
} from "./api";

interface CartLine {
  item: InventoryItem;
  qty: number;
  unitPriceInput: string;
}

function formatDateTime(iso: string, lang: "vi" | "en"): string {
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

export function SalesView() {
  const { t, lang } = useI18n();
  const pickerRef = useRef<HTMLInputElement | null>(null);

  // SKU picker
  const [skus, setSkus] = useState<InventoryItem[]>([]);
  const [pickerSearch, setPickerSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountInput, setDiscountInput] = useState("");
  const [noteInput, setNoteInput] = useState("");

  // Sales history
  const [salesData, setSalesData] = useState<SalesListResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<SalesStatusFilter>("all");
  const [selectedDetail, setSelectedDetail] = useState<SaleOrderDetail | null>(null);
  const [confirmingVoidId, setConfirmingVoidId] = useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll(filter = statusFilter) {
    try {
      const [inv, history] = await Promise.all([
        listInventory("", "all"),
        listSales(filter, 100),
      ]);
      setSkus(inv.items);
      setSalesData(history);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  useEffect(() => {
    void refreshAll("all");
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        setSalesData(await listSales(statusFilter, 100));
      } catch (err) {
        setError(extractErrorMessage(err));
      }
    })();
  }, [statusFilter]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedDetail(null);
        setConfirmingVoidId(null);
      }
    }
    const onSearch = () => pickerRef.current?.focus();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("emxinh:search", onSearch);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("emxinh:search", onSearch);
    };
  }, []);

  const filteredSkus = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return skus;
    return skus.filter(
      (s) =>
        s.product_name.toLowerCase().includes(q) ||
        s.color.toLowerCase().includes(q) ||
        s.size.toLowerCase().includes(q) ||
        (s.sku_code ?? "").toLowerCase().includes(q)
    );
  }, [skus, pickerSearch]);

  function addToCart(item: InventoryItem) {
    if (item.stock_qty <= 0) return;
    setError(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.item.variant_id === item.variant_id);
      if (existing) {
        if (existing.qty >= item.stock_qty) return prev;
        return prev.map((c) =>
          c.item.variant_id === item.variant_id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      const defaultPrice = item.default_sale_price_vnd ?? item.last_unit_cost_vnd ?? 0;
      return [
        ...prev,
        {
          item,
          qty: 1,
          unitPriceInput: defaultPrice > 0 ? String(defaultPrice) : "",
        },
      ];
    });
  }

  function updateCartQty(variantId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.item.variant_id !== variantId) return c;
          const nextQty = Math.min(c.item.stock_qty, c.qty + delta);
          return { ...c, qty: nextQty };
        })
        .filter((c) => c.qty > 0)
    );
  }

  function updateCartPrice(variantId: number, value: string) {
    setCart((prev) =>
      prev.map((c) =>
        c.item.variant_id === variantId ? { ...c, unitPriceInput: value } : c
      )
    );
  }

  function removeCartLine(variantId: number) {
    setCart((prev) => prev.filter((c) => c.item.variant_id !== variantId));
  }

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let estCost = 0;
    for (const line of cart) {
      const unitPrice = parseVnd(line.unitPriceInput);
      subtotal += unitPrice * line.qty;
      estCost += (line.item.last_unit_cost_vnd ?? 0) * line.qty;
    }
    const discount = parseVnd(discountInput);
    const total = Math.max(0, subtotal - discount);
    const estProfit = total - estCost;
    return { subtotal, discount, total, estCost, estProfit };
  }, [cart, discountInput]);

  async function handleCompleteSale(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createSale({
        discount_vnd: parseVnd(discountInput),
        note: noteInput.trim() || null,
        items: cart.map((c) => ({
          variant_id: c.item.variant_id,
          qty: c.qty,
          unit_sale_price_vnd: parseVnd(c.unitPriceInput),
        })),
      });
      setCart([]);
      setDiscountInput("");
      setNoteInput("");
      setSelectedDetail(created);
      setNotice(
        t.sales.saleSuccess(created.order.id, formatVnd(created.order.total_vnd))
      );
      await refreshAll(statusFilter);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenSale(orderId: number) {
    setConfirmingVoidId(null);
    try {
      setSelectedDetail(await getSaleDetail(orderId));
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  async function handleVoidSale(orderId: number) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await voidSale(orderId, null);
      setSelectedDetail(updated);
      setConfirmingVoidId(null);
      setNotice(t.sales.voidSuccess(orderId));
      await refreshAll(statusFilter);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-sm text-[#1f1d1b] focus:border-[#9f3b49] focus:outline-none focus:ring-2 focus:ring-[#9f3b49]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee] dark:focus:border-[#e68a98]";

  const summary = salesData?.summary;
  const orders = salesData?.orders ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
          {t.sales.title}
        </h2>
        <p className="mt-1 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.sales.subtitle}
        </p>
      </header>

      {notice && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      {/* Split POS workspace: SKU picker + Active sale slip */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Fast SKU picker */}
        <section className="rounded-xl border border-[#e7e2dc] bg-white p-4 lg:col-span-7 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
              {t.sales.pickerTitle}
            </h3>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c847b]"
                strokeWidth={1.75}
              />
              <input
                ref={pickerRef}
                className={`${inputClass} pl-8`}
                placeholder={t.sales.pickerSearch}
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="max-h-[380px] divide-y divide-[#f0ebe5] overflow-y-auto pr-1 dark:divide-[#262320]">
            {filteredSkus.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6f6861] dark:text-[#9c948b]">
                {t.sales.noMatchingSku}
              </p>
            ) : (
              filteredSkus.map((sku) => {
                const inCart =
                  cart.find((c) => c.item.variant_id === sku.variant_id)?.qty ?? 0;
                const remaining = sku.stock_qty - inCart;
                const disabled = remaining <= 0;
                return (
                  <div
                    key={sku.variant_id}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                        {sku.product_name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6f6861] tabular-nums dark:text-[#9c948b]">
                        {[sku.color || "—", sku.size].join(" / ")} ·{" "}
                        {sku.stock_qty > 0 ? (
                          <span className="text-emerald-700 dark:text-emerald-300">
                            {t.sales.inStockTag(remaining)}
                          </span>
                        ) : (
                          <span className="text-stone-400 dark:text-stone-500">
                            {t.sales.outOfStockTag}
                          </span>
                        )}
                        {sku.last_unit_cost_vnd != null && (
                          <span> · {formatVnd(sku.last_unit_cost_vnd)}</span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(sku)}
                      disabled={disabled}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1 text-xs font-medium text-[#3b3632] transition hover:border-[#9f3b49] hover:text-[#9f3b49] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#35312c] dark:bg-[#22201d] dark:text-[#e8e3dd] dark:hover:border-[#e68a98] dark:hover:text-[#e68a98]"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t.sales.addToCart}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Active sale slip */}
        <section className="flex flex-col justify-between rounded-xl border border-[#e7e2dc] bg-white p-4 lg:col-span-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <form onSubmit={handleCompleteSale} className="flex h-full flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-[#ece7e1] pb-3 dark:border-[#2b2825]">
                <div className="flex items-center gap-2">
                  <ShoppingBag
                    className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]"
                    strokeWidth={1.75}
                  />
                  <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                    {t.sales.cartTitle} ({cart.reduce((s, c) => s + c.qty, 0)})
                  </h3>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs text-[#6f6861] hover:text-red-700 dark:text-[#9c948b] dark:hover:text-red-300"
                  >
                    {t.sales.clearCart}
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#6f6861] dark:text-[#9c948b]">
                  {t.sales.cartEmpty}
                </p>
              ) : (
                <ul className="mt-3 max-h-[220px] divide-y divide-[#f0ebe5] overflow-y-auto pr-1 dark:divide-[#262320]">
                  {cart.map((line) => (
                    <li key={line.item.variant_id} className="space-y-2 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                            {line.item.product_name}
                          </p>
                          <p className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                            {[line.item.color || "—", line.item.size].join(" / ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCartLine(line.item.variant_id)}
                          className="rounded p-1 text-[#8c847b] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          aria-label={t.sales.clearCart}
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-lg border border-[#dbd4cc] dark:border-[#35312c]">
                          <button
                            type="button"
                            onClick={() => updateCartQty(line.item.variant_id, -1)}
                            className="px-2 py-1 text-[#5e5750] hover:bg-[#f5f2ee] dark:text-[#b5aea6] dark:hover:bg-[#252320]"
                            aria-label="Giảm"
                          >
                            <Minus className="h-3 w-3" strokeWidth={2} />
                          </button>
                          <span className="w-8 text-center text-xs font-semibold tabular-nums">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(line.item.variant_id, 1)}
                            disabled={line.qty >= line.item.stock_qty}
                            className="px-2 py-1 text-[#5e5750] hover:bg-[#f5f2ee] disabled:opacity-40 dark:text-[#b5aea6] dark:hover:bg-[#252320]"
                            aria-label="Tăng"
                          >
                            <Plus className="h-3 w-3" strokeWidth={2} />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#6f6861] dark:text-[#9c948b]">
                            {t.sales.unitPriceLabel}
                          </span>
                          <input
                            className="w-28 rounded-lg border border-[#dbd4cc] bg-white px-2 py-1 text-right text-xs font-medium tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
                            value={line.unitPriceInput}
                            onChange={(e) =>
                              updateCartPrice(line.item.variant_id, e.target.value)
                            }
                            placeholder="250000"
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-3 border-t border-[#ece7e1] pt-3 dark:border-[#2b2825]">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs text-[#5e5750] dark:text-[#a8a097]">
                  <span>{t.sales.discountLabel}</span>
                  <input
                    className={`${inputClass} tabular-nums`}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#5e5750] dark:text-[#a8a097]">
                  <span>{t.sales.noteLabel}</span>
                  <input
                    className={inputClass}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder={t.sales.notePlaceholder}
                  />
                </label>
              </div>

              <dl className="space-y-1.5 rounded-lg bg-[#f7f4f0] p-3 text-xs dark:bg-[#22201d]">
                <div className="flex justify-between">
                  <dt className="text-[#6f6861] dark:text-[#9c948b]">{t.sales.subtotal}</dt>
                  <dd className="font-medium tabular-nums">{formatVnd(cartTotals.subtotal)}</dd>
                </div>
                <div className="flex justify-between text-sm">
                  <dt className="font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                    {t.sales.totalCollect}
                  </dt>
                  <dd className="font-semibold tabular-nums text-[#9f3b49] dark:text-[#e68a98]">
                    {formatVnd(cartTotals.total)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[#e7e2dc] pt-1.5 dark:border-[#322e2a]">
                  <dt className="text-[#6f6861] dark:text-[#9c948b]">
                    {t.sales.estCost} / {t.sales.estProfit}
                  </dt>
                  <dd className="tabular-nums">
                    <span className="text-[#6f6861] dark:text-[#9c948b]">
                      {formatVnd(cartTotals.estCost)}
                    </span>{" "}
                    /{" "}
                    <span
                      className={`font-semibold ${
                        cartTotals.estProfit >= 0
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-red-700 dark:text-red-300"
                      }`}
                    >
                      {formatVnd(cartTotals.estProfit)}
                    </span>
                  </dd>
                </div>
              </dl>

              <button
                type="submit"
                disabled={busy || cart.length === 0}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#9f3b49] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#87303d] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Receipt className="h-4 w-4" strokeWidth={1.75} />
                {t.sales.completeSale}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Reconciled sales report summary */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.sales.statOrders}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.order_count ?? 0}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.sales.statUnits}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.total_qty ?? 0}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.sales.statRevenue}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {formatVnd(summary?.total_revenue_vnd ?? 0)}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.sales.statProfit}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {formatVnd(summary?.total_profit_vnd ?? 0)}
          </dd>
        </div>
      </dl>

      {/* Sales history table */}
      <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
              {t.sales.historyTitle}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: t.sales.filterAll },
                { id: "completed", label: t.sales.filterCompleted },
                { id: "voided", label: t.sales.filterVoided },
              ] as { id: SalesStatusFilter; label: string }[]
            ).map((f) => {
              const active = statusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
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
        </div>

        {orders.length === 0 ? (
          <p className="mt-4 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {t.sales.noHistory}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#e7e2dc] text-xs text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                  <th className="py-2 pr-3 font-medium">{t.sales.colOrder}</th>
                  <th className="py-2 pr-3 font-medium">{t.sales.colTime}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.colQty}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.colRevenue}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.colCost}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.colProfit}</th>
                  <th className="py-2 font-medium">{t.sales.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                {orders.map((o) => {
                  const isSelected = selectedDetail?.order.id === o.id;
                  const isVoided = o.status === "voided";
                  return (
                    <tr
                      key={o.id}
                      onClick={() => void handleOpenSale(o.id)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-[#9f3b49]/6 dark:bg-[#e68a98]/10"
                          : "hover:bg-[#faf7f4] dark:hover:bg-[#22201d]"
                      } ${isVoided ? "opacity-60" : ""}`}
                    >
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold">
                        #{o.id}
                      </td>
                      <td className="py-2.5 pr-3 text-xs tabular-nums text-[#5e5750] dark:text-[#a8a097]">
                        {formatDateTime(o.sold_at, lang)}
                        {o.note ? ` · ${o.note}` : ""}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{o.total_qty}</td>
                      <td className="py-2.5 pr-3 text-right font-medium tabular-nums">
                        {formatVnd(o.total_vnd)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                        {formatVnd(o.total_cost_vnd)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                        {isVoided ? "—" : formatVnd(o.profit_vnd)}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${
                            isVoided
                              ? "border-stone-300 bg-stone-100 text-stone-600 dark:border-stone-700 dark:bg-stone-800/60 dark:text-stone-400"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                          }`}
                        >
                          {isVoided ? t.sales.statusVoided : t.sales.statusCompleted}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Selected sale detail panel */}
      {selectedDetail && (
        <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece7e1] pb-3 dark:border-[#2b2825]">
            <div>
              <h4 className="text-base font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.sales.detailTitle(selectedDetail.order.id)}
              </h4>
              <p className="mt-0.5 text-xs tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                {formatDateTime(selectedDetail.order.sold_at, lang)}
                {selectedDetail.order.note ? ` · ${selectedDetail.order.note}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedDetail.order.status === "completed" &&
                (confirmingVoidId === selectedDetail.order.id ? (
                  <button
                    type="button"
                    onClick={() => void handleVoidSale(selectedDetail.order.id)}
                    disabled={busy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {t.sales.confirmVoid}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingVoidId(selectedDetail.order.id)}
                    disabled={busy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {t.sales.voidSale}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => {
                  setSelectedDetail(null);
                  setConfirmingVoidId(null);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.sales.close}
              </button>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e7e2dc] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                  <th className="py-2 pr-3 font-medium">{t.order.colProduct}</th>
                  <th className="py-2 pr-3 font-medium">{t.order.colColorSize}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.colQty}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.unitPriceLabel}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.inventory.colUnitCost}</th>
                  <th className="py-2 text-right font-medium">{t.sales.colProfit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                {selectedDetail.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 pr-3 font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                      {it.product_name}
                    </td>
                    <td className="py-2 pr-3 text-[#5e5750] dark:text-[#b5aea6]">
                      {[it.color || "—", it.size].join(" / ")}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{it.qty}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {formatVnd(it.unit_sale_price_vnd)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                      {formatVnd(it.unit_cost_vnd_snapshot)}
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatVnd(it.line_profit_vnd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
