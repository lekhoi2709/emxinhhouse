import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
} from "@/components/ui/TableControls";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import {
  createCustomer,
  CustomerSummary,
  listCustomers,
} from "@/features/customers/api";
import { InventoryItem, listInventory } from "@/features/inventory/api";
import {
  computePromotionDiscount,
  listPromotions,
  Promotion,
} from "@/features/promotions/api";
import { InvoiceModal } from "@/features/sales/InvoiceModal";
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
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState("");
  const [quickCustPhone, setQuickCustPhone] = useState("");

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [selectedPromoId, setSelectedPromoId] = useState<number | "">("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "transfer" | "card">("cash");
  const [invoiceDetail, setInvoiceDetail] = useState<SaleOrderDetail | null>(null);
  const [dragCol, setDragCol] = useState<string | null>(null);

  const salesColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "code", label: t.sales.colOrder, defaultWidth: 105, minWidth: 85, locked: true },
      { key: "time", label: t.sales.colTime, defaultWidth: 250, minWidth: 140 },
      { key: "qty", label: t.sales.colQty, defaultWidth: 80, minWidth: 68, align: "right" },
      { key: "revenue", label: t.sales.colRevenue, defaultWidth: 135, minWidth: 105, align: "right" },
      { key: "cost", label: t.sales.colCost, defaultWidth: 130, minWidth: 100, align: "right" },
      { key: "profit", label: t.sales.colProfit, defaultWidth: 130, minWidth: 100, align: "right" },
      { key: "status", label: t.sales.colStatus, defaultWidth: 115, minWidth: 90 },
    ],
    [t]
  );
  const salesLayout = useTableLayout("sales_history", salesColumnSpecs);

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
      const [inv, history, custs, promos] = await Promise.all([
        listInventory("", "all"),
        listSales(filter, 100),
        listCustomers(""),
        listPromotions(true),
      ]);
      setSkus(inv.items);
      setSalesData(history);
      setCustomers(custs);
      setPromotions(promos);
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

  const activePromo = useMemo(
    () =>
      selectedPromoId === ""
        ? null
        : promotions.find((p) => p.id === selectedPromoId) ?? null,
    [promotions, selectedPromoId]
  );

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let estCost = 0;
    for (const line of cart) {
      const unitPrice = parseVnd(line.unitPriceInput);
      subtotal += unitPrice * line.qty;
      estCost += (line.item.last_unit_cost_vnd ?? 0) * line.qty;
    }
    const manualDiscount = parseVnd(discountInput);
    const promoDiscount = computePromotionDiscount(activePromo, subtotal);
    const discount = Math.min(subtotal, manualDiscount + promoDiscount);
    const total = Math.max(0, subtotal - discount);
    const estProfit = total - estCost;
    return { subtotal, manualDiscount, promoDiscount, discount, total, estCost, estProfit };
  }, [cart, discountInput, activePromo]);

  async function handleQuickCreateCustomer() {
    if (!quickCustName.trim()) return;
    setError(null);
    try {
      const created = await createCustomer({
        name: quickCustName.trim(),
        phone: quickCustPhone.trim() || null,
      });
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(created.id);
      setQuickCustName("");
      setQuickCustPhone("");
      setQuickCustOpen(false);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  async function handleCompleteSale(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createSale({
        discount_vnd: parseVnd(discountInput),
        customer_id: selectedCustomerId === "" ? null : selectedCustomerId,
        promotion_id: selectedPromoId === "" ? null : selectedPromoId,
        payment_method: paymentMethod,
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
      setSelectedCustomerId("");
      setSelectedPromoId("");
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
    "h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15";

  const summary = salesData?.summary;
  const orders = salesData?.orders ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          {t.sales.title}
        </h2>
        <p className="mt-1 text-sm text-muted">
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
        {/* Left: Fast SKU picker — stretches smoothly to match right card height with zero bottom gap */}
        <section className="flex flex-col rounded-xl border border-border bg-surface p-4 lg:col-span-7">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-3">
            <h3 className="text-sm font-semibold text-foreground">
              {t.sales.pickerTitle}
            </h3>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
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

          <div className="relative min-h-[380px] flex-1">
            <div className="max-h-[420px] divide-y divide-border overflow-y-auto pr-1 lg:absolute lg:inset-0 lg:max-h-none">
            {filteredSkus.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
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
                      <p className="truncate font-medium text-foreground">
                        {sku.product_name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted tabular-nums">
                        {[sku.color || "—", sku.size].join(" / ")} ·{" "}
                        {sku.stock_qty > 0 ? (
                          <span className="text-emerald-700 dark:text-emerald-300">
                            {t.sales.inStockTag(remaining)}
                          </span>
                        ) : (
                          <span className="text-muted">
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
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-subtle transition hover:border-accent-soft hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t.sales.addToCart}
                    </button>
                  </div>
                );
              })
            )}
            </div>
          </div>
        </section>

        {/* Right: Active sale slip */}
        <section className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4 lg:col-span-5">
          <form onSubmit={handleCompleteSale} className="flex h-full flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag
                    className="h-4 w-4 text-accent"
                    strokeWidth={1.75}
                  />
                  <h3 className="text-sm font-semibold text-foreground">
                    {t.sales.cartTitle} ({cart.reduce((s, c) => s + c.qty, 0)})
                  </h3>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs text-muted hover:text-red-700 dark:hover:text-red-300"
                  >
                    {t.sales.clearCart}
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">
                  {t.sales.cartEmpty}
                </p>
              ) : (
                <ul className="mt-3 max-h-[220px] divide-y divide-border overflow-y-auto pr-1">
                  {cart.map((line) => (
                    <li key={line.item.variant_id} className="space-y-2 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {line.item.product_name}
                          </p>
                          <p className="text-xs text-muted">
                            {[line.item.color || "—", line.item.size].join(" / ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCartLine(line.item.variant_id)}
                          className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          aria-label={t.sales.clearCart}
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface">
                          <button
                            type="button"
                            onClick={() => updateCartQty(line.item.variant_id, -1)}
                            className="inline-flex h-full w-7 items-center justify-center text-subtle hover:bg-surface-hover hover:text-foreground"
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
                            className="inline-flex h-full w-7 items-center justify-center text-subtle hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
                            aria-label="Tăng"
                          >
                            <Plus className="h-3 w-3" strokeWidth={2} />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="whitespace-nowrap text-[11px] text-muted">
                            {t.sales.unitPriceLabel}
                          </span>
                          <Input
                            uiSize="sm"
                            className="w-28 text-right font-medium tabular-nums"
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

            <div className="space-y-3 border-t border-border pt-3">
              {/* Clean symmetrical 2-column POS form with identical h-9 shadcn controls */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex h-4 items-center justify-between gap-2 text-xs font-medium text-muted">
                    <span className="truncate">
                      {lang === "en" ? "Customer" : "Khách hàng"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickCustOpen((v) => !v)}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                    >
                      <UserPlus className="h-3 w-3" strokeWidth={1.75} />
                      <span>{lang === "en" ? "New" : "Tạo nhanh"}</span>
                    </button>
                  </div>
                  <Select
                    value={selectedCustomerId}
                    onChange={(e) =>
                      setSelectedCustomerId(e.target.value ? Number(e.target.value) : "")
                    }
                  >
                    <option value="">{lang === "en" ? "Walk-in guest" : "Khách lẻ"}</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` (${c.phone})` : ""}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="block h-4 truncate text-xs font-medium text-muted">
                    {lang === "en" ? "Promotion" : "Khuyến mãi"}
                  </label>
                  <Select
                    value={selectedPromoId}
                    onChange={(e) =>
                      setSelectedPromoId(e.target.value ? Number(e.target.value) : "")
                    }
                  >
                    <option value="">{lang === "en" ? "None" : "Không áp dụng"}</option>
                    {promotions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (
                        {p.discount_type === "percent"
                          ? `-${p.discount_value}%`
                          : `-${formatVnd(p.discount_value)}`}
                        )
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {quickCustOpen && (
                <div className="flex items-center gap-2 rounded-md border border-border bg-surface-subtle p-2">
                  <Input
                    uiSize="sm"
                    className="flex-1"
                    placeholder={lang === "en" ? "Customer name *" : "Tên khách *"}
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                  />
                  <Input
                    uiSize="sm"
                    className="w-28 tabular-nums"
                    placeholder={lang === "en" ? "Phone" : "SĐT"}
                    value={quickCustPhone}
                    onChange={(e) => setQuickCustPhone(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => void handleQuickCreateCustomer()}
                    className="btn-accent inline-flex h-8 shrink-0 items-center rounded-md px-3 text-xs font-medium"
                  >
                    {lang === "en" ? "Save" : "Lưu"}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block h-4 truncate text-xs font-medium text-muted">
                    {lang === "en" ? "Payment" : "Thanh toán"}
                  </label>
                  <Select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as "cash" | "transfer" | "card")
                    }
                  >
                    <option value="cash">{lang === "en" ? "Cash" : "Tiền mặt"}</option>
                    <option value="transfer">{lang === "en" ? "Transfer" : "Chuyển khoản"}</option>
                    <option value="card">{lang === "en" ? "Card" : "Thẻ"}</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="block h-4 truncate text-xs font-medium text-muted">
                    {lang === "en" ? "Extra discount (₫)" : "Giảm thêm (₫)"}
                  </label>
                  <Input
                    inputMode="numeric"
                    className="tabular-nums"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block h-4 truncate text-xs font-medium text-muted">
                  {lang === "en" ? "Note" : "Ghi chú"}
                </label>
                <Input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={t.sales.notePlaceholder}
                />
              </div>

              <dl className="space-y-1.5 rounded-lg bg-surface-subtle p-3 text-xs">
                <div className="flex justify-between">
                  <dt className="text-muted">{t.sales.subtotal}</dt>
                  <dd className="font-medium tabular-nums">{formatVnd(cartTotals.subtotal)}</dd>
                </div>
                {cartTotals.promoDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <dt>{activePromo?.name}</dt>
                    <dd className="font-medium tabular-nums">
                      -{formatVnd(cartTotals.promoDiscount)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <dt className="font-semibold text-foreground">
                    {t.sales.totalCollect}
                  </dt>
                  <dd className="font-semibold tabular-nums text-accent">
                    {formatVnd(cartTotals.total)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5">
                  <dt className="text-muted">
                    {t.sales.estCost} / {t.sales.estProfit}
                  </dt>
                  <dd className="tabular-nums">
                    <span className="text-muted">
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
                className="btn-accent inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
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
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.sales.statOrders}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.order_count ?? 0}
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.sales.statUnits}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {summary?.total_qty ?? 0}
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.sales.statRevenue}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {formatVnd(summary?.total_revenue_vnd ?? 0)}
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.sales.statProfit}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {formatVnd(summary?.total_profit_vnd ?? 0)}
          </dd>
        </div>
      </dl>

      {/* Sales history table */}
      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-accent" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-foreground">
              {t.sales.historyTitle}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
                  className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition ${
                    active
                      ? "bg-foreground text-background"
                      : "border border-border bg-surface text-subtle hover:bg-surface-hover"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
            <TableLayoutPicker layout={salesLayout} />
          </div>
        </div>

        {orders.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            {t.sales.noHistory}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table
              style={{ width: `${salesLayout.totalWidth}px`, minWidth: "100%" }}
              className="table-fixed border-collapse text-left text-sm"
            >
              <TableColGroup layout={salesLayout} />
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  {salesLayout.visibleColumns.map((col) => (
                    <ResizableTh
                      key={col.key}
                      column={col}
                      layout={salesLayout}
                      draggingKey={dragCol}
                      onDragKeyChange={setDragCol}
                      className="px-3 py-2"
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.map((o) => {
                  const isSelected = selectedDetail?.order.id === o.id;
                  const isVoided = o.status === "voided";
                  return (
                    <tr
                      key={o.id}
                      onClick={() => void handleOpenSale(o.id)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-accent-soft"
                          : "hover:bg-surface-hover"
                      } ${isVoided ? "opacity-60" : ""}`}
                    >
                      {salesLayout.visibleColumns.map((col) => {
                        switch (col.key) {
                          case "code":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3 py-2.5 font-mono text-xs font-semibold">
                                {o.invoice_code || `#${o.id}`}
                              </td>
                            );
                          case "time":
                            return (
                              <td key={col.key} className="truncate px-3 py-2.5 text-xs text-subtle">
                                <span className="whitespace-nowrap tabular-nums">
                                  {formatDateTime(o.sold_at, lang)}
                                </span>
                                {o.customer_name ? ` · ${o.customer_name}` : ""}
                                {o.note ? ` · ${o.note}` : ""}
                              </td>
                            );
                          case "qty":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                                {o.total_qty}
                              </td>
                            );
                          case "revenue":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums">
                                {formatVnd(o.total_vnd)}
                              </td>
                            );
                          case "cost":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-muted">
                                {formatVnd(o.total_cost_vnd)}
                              </td>
                            );
                          case "profit":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                                {isVoided ? "—" : formatVnd(o.profit_vnd)}
                              </td>
                            );
                          case "status":
                            return (
                              <td key={col.key} className="whitespace-nowrap px-3 py-2.5">
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${
                                    isVoided
                                      ? "border-border bg-surface-subtle text-muted"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  }`}
                                >
                                  {isVoided ? t.sales.statusVoided : t.sales.statusCompleted}
                                </span>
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
      </section>

      {/* Selected sale detail panel */}
      {selectedDetail && (
        <section className="rounded-xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <h4 className="text-base font-semibold text-foreground">
                {selectedDetail.order.invoice_code || t.sales.detailTitle(selectedDetail.order.id)}
              </h4>
              <p className="mt-0.5 text-xs tabular-nums text-muted">
                {formatDateTime(selectedDetail.order.sold_at, lang)}
                {selectedDetail.order.customer_name
                  ? ` · ${selectedDetail.order.customer_name}`
                  : ""}
                {selectedDetail.order.promotion_name
                  ? ` · ${selectedDetail.order.promotion_name}`
                  : ""}
                {selectedDetail.order.note ? ` · ${selectedDetail.order.note}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInvoiceDetail(selectedDetail)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Invoice" : "Hoá đơn"}
              </button>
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
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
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
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.sales.close}
              </button>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th className="py-2 pr-3 font-medium">{t.order.colProduct}</th>
                  <th className="py-2 pr-3 font-medium">{t.order.colColorSize}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.colQty}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.sales.unitPriceLabel}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.inventory.colUnitCost}</th>
                  <th className="py-2 text-right font-medium">{t.sales.colProfit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {selectedDetail.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 pr-3 font-medium text-foreground">
                      {it.product_name}
                    </td>
                    <td className="py-2 pr-3 text-subtle">
                      {[it.color || "—", it.size].join(" / ")}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{it.qty}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {formatVnd(it.unit_sale_price_vnd)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted">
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

          <div className="mt-4 border-t border-border pt-3">
            <AttachmentGallery
              entityType="sales_order"
              entityId={selectedDetail.order.id}
              title={
                lang === "en"
                  ? "Transfer receipt / bill (optional)"
                  : "Ảnh bill chuyển khoản / chứng từ (không bắt buộc)"
              }
              compact
            />
          </div>
        </section>
      )}

      <InvoiceModal
        detail={invoiceDetail}
        onClose={() => setInvoiceDetail(null)}
      />
    </div>
  );
}
