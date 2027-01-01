import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Minus,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  UserPlus,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import {
  DateRangeFilter,
  DateRangeValue,
  rangeFromPreset,
} from "@/components/ui/DateRangeFilter";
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
import { useToast } from "@/components/ui/Toast";
import {
  getCachedRelativeImageDataUrl,
  readRelativeImageDataUrl,
} from "@/features/attachments/api";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import {
  createCustomer,
  CustomerSummary,
  listCustomers,
} from "@/features/customers/api";
import { InventoryItem, listInventory } from "@/features/inventory/api";
import { listProducts, ProductWithVariants } from "@/features/products/api";
import {
  computePromotionDiscount,
  listPromotions,
  Promotion,
} from "@/features/promotions/api";
import { InvoiceModal } from "@/features/sales/InvoiceModal";
import { useI18n } from "@/lib/i18n";
import { extractErrorMessage, formatVnd, parseVnd } from "@/lib/format";
import { getCached, setCached } from "@/lib/viewCache";
import {
  SaleOrderDetail,
  SaleOrderItemView,
  SalesListResponse,
  SalesStatusFilter,
  createSale,
  getSaleDetail,
  listSales,
  returnOrExchangeSaleItem,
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

interface SalesSnapshot {
  skus: InventoryItem[];
  salesData: SalesListResponse;
  customers: CustomerSummary[];
  promotions: Promotion[];
}

export function SalesView() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const didMountFilterRef = useRef(false);
  const cachedSales = getCached<SalesSnapshot>("sales:snapshot");
  const { sort, toggleSort } = useTableSort();

  // SKU picker + product thumbnails (loaded from RAM cache / background)
  const [skus, setSkus] = useState<InventoryItem[]>(cachedSales?.skus ?? []);
  const [productCovers, setProductCovers] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    const cachedProds = getCached<ProductWithVariants[]>("products");
    for (const p of cachedProds ?? []) {
      if (p.product.cover_image_path) {
        const hit = getCachedRelativeImageDataUrl(p.product.cover_image_path);
        if (hit) map[p.product.id] = hit;
      }
    }
    return map;
  });
  const [pickerSearch, setPickerSearch] = useState("");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountInput, setDiscountInput] = useState("");
  const [cashTenderedInput, setCashTenderedInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [customers, setCustomers] = useState<CustomerSummary[]>(cachedSales?.customers ?? []);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState("");
  const [quickCustPhone, setQuickCustPhone] = useState("");

  const [promotions, setPromotions] = useState<Promotion[]>(cachedSales?.promotions ?? []);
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
  const [salesData, setSalesData] = useState<SalesListResponse | null>(
    cachedSales?.salesData ?? null
  );
  const [statusFilter, setStatusFilter] = useState<SalesStatusFilter>("all");
  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    rangeFromPreset("all")
  );
  const [selectedDetail, setSelectedDetail] = useState<SaleOrderDetail | null>(null);
  const [confirmingVoidId, setConfirmingVoidId] = useState<number | null>(null);

  // Item return / size exchange modal state
  const [exchangeItem, setExchangeItem] = useState<SaleOrderItemView | null>(null);
  const [exMode, setExMode] = useState<"exchange" | "return">("exchange");
  const [exQty, setExQty] = useState("1");
  const [exTargetVariantId, setExTargetVariantId] = useState<number | "">("");
  const [exTargetPrice, setExTargetPrice] = useState("");
  const [exNote, setExNote] = useState("");
  const [exBusy, setExBusy] = useState(false);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll(
    filter = statusFilter,
    from = dateRange.from,
    to = dateRange.to
  ) {
    try {
      const [inv, history, custs, promos] = await Promise.all([
        listInventory("", "all"),
        listSales(filter, 200, from, to),
        listCustomers(""),
        listPromotions(true),
      ]);
      if (filter === "all" && !from && !to) {
        setCached<SalesSnapshot>("sales:snapshot", {
          skus: inv.items,
          salesData: history,
          customers: custs,
          promotions: promos,
        });
      }
      setSkus(inv.items);
      setSalesData(history);
      setCustomers(custs);
      setPromotions(promos);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  useEffect(() => {
    void refreshAll("all", null, null);
    // Hydrate product cover thumbnails asynchronously for fast visual SKU picking
    void (async () => {
      try {
        const prods = getCached<ProductWithVariants[]>("products") ?? (await listProducts(""));
        const immediate: Record<number, string> = {};
        const missing: ProductWithVariants[] = [];
        for (const p of prods) {
          const path = p.product.cover_image_path;
          if (!path) continue;
          const hit = getCachedRelativeImageDataUrl(path);
          if (hit) immediate[p.product.id] = hit;
          else missing.push(p);
        }
        if (Object.keys(immediate).length > 0) {
          setProductCovers((prev) => ({ ...prev, ...immediate }));
        }
        if (missing.length > 0) {
          const loaded = await Promise.all(
            missing.slice(0, 40).map(async (p) => {
              try {
                const url = await readRelativeImageDataUrl(p.product.cover_image_path!);
                return [p.product.id, url] as const;
              } catch {
                return null;
              }
            })
          );
          const fetched: Record<number, string> = {};
          for (const e of loaded) {
            if (e) fetched[e[0]] = e[1];
          }
          if (Object.keys(fetched).length > 0) {
            setProductCovers((prev) => ({ ...prev, ...fetched }));
          }
        }
      } catch {
        // Ignore non-critical thumbnail preload errors
      }
    })();
  }, []);

  useEffect(() => {
    if (!didMountFilterRef.current) {
      didMountFilterRef.current = true;
      return;
    }
    void (async () => {
      try {
        setSalesData(
          await listSales(statusFilter, 200, dateRange.from, dateRange.to)
        );
      } catch (err) {
        setError(extractErrorMessage(err));
      }
    })();
  }, [statusFilter, dateRange.from, dateRange.to]);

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
    return skus.filter((s) => {
      if (inStockOnly && s.stock_qty <= 0) return false;
      if (!q) return true;
      return (
        s.product_name.toLowerCase().includes(q) ||
        s.color.toLowerCase().includes(q) ||
        s.size.toLowerCase().includes(q) ||
        (s.sku_code ?? "").toLowerCase().includes(q)
      );
    });
  }, [skus, pickerSearch, inStockOnly]);

  const singleQuickAddMatch = useMemo(() => {
    if (!pickerSearch.trim()) return null;
    const available = filteredSkus.filter((sku) => {
      const inCart =
        cart.find((c) => c.item.variant_id === sku.variant_id)?.qty ?? 0;
      return sku.stock_qty - inCart > 0;
    });
    return available.length === 1 ? available[0] : null;
  }, [filteredSkus, pickerSearch, cart]);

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
      setCashTenderedInput("");
      setNoteInput("");
      setSelectedCustomerId("");
      setSelectedPromoId("");
      setSelectedDetail(created);
      setNotice(null);
      toast.success(
        t.sales.saleSuccess(created.order.id, formatVnd(created.order.total_vnd))
      );
      await refreshAll(statusFilter, dateRange.from, dateRange.to);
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
      setNotice(null);
      toast.success(t.sales.voidSuccess(orderId));
      await refreshAll(statusFilter, dateRange.from, dateRange.to);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const exchangeCandidates = useMemo(() => {
    if (!exchangeItem) return [];
    const inStock = skus.filter(
      (s) => s.variant_id !== exchangeItem.variant_id && s.stock_qty > 0
    );
    // Prioritize same product (different size/color) at the top for 1-click size exchanges
    return [...inStock].sort((a, b) => {
      const aSame = a.product_name === exchangeItem.product_name ? 0 : 1;
      const bSame = b.product_name === exchangeItem.product_name ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return a.product_name.localeCompare(b.product_name);
    });
  }, [exchangeItem, skus]);

  function openExchangeModal(item: SaleOrderItemView) {
    setError(null);
    setExchangeItem(item);
    setExMode("exchange");
    setExQty("1");
    const sameProduct = skus.find(
      (s) =>
        s.variant_id !== item.variant_id &&
        s.stock_qty > 0 &&
        s.product_name === item.product_name
    );
    const fallback = skus.find(
      (s) => s.variant_id !== item.variant_id && s.stock_qty > 0
    );
    const first = sameProduct ?? fallback ?? null;
    setExTargetVariantId(first ? first.variant_id : "");
    setExTargetPrice(
      String(first?.default_sale_price_vnd ?? item.unit_sale_price_vnd)
    );
    setExNote("");
  }

  async function handleSubmitExchange(e: FormEvent) {
    e.preventDefault();
    if (!selectedDetail || !exchangeItem) return;
    const qtyNum = Number.parseInt(exQty, 10) || 0;
    if (qtyNum <= 0 || qtyNum > exchangeItem.qty) {
      setError(
        lang === "en"
          ? `Quantity must be between 1 and ${exchangeItem.qty}.`
          : `Số lượng phải từ 1 đến ${exchangeItem.qty}.`
      );
      return;
    }
    if (exMode === "exchange" && !exTargetVariantId) {
      setError(
        lang === "en"
          ? "Select an in-stock SKU to exchange into."
          : "Vui lòng chọn size/mẫu còn tồn để đổi."
      );
      return;
    }
    setExBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await returnOrExchangeSaleItem({
        sales_order_id: selectedDetail.order.id,
        sale_item_id: exchangeItem.id,
        return_qty: qtyNum,
        exchange_variant_id:
          exMode === "exchange" ? Number(exTargetVariantId) : null,
        exchange_unit_price_vnd:
          exMode === "exchange" ? parseVnd(exTargetPrice) : null,
        note: exNote.trim() || null,
      });
      setSelectedDetail(updated);
      setExchangeItem(null);
      setNotice(null);
      toast.success(
        exMode === "exchange"
          ? lang === "en"
            ? "Exchanged item and updated stock."
            : "Đã đổi size/mẫu và tự động cập nhật tồn kho."
          : lang === "en"
            ? "Returned item and restored stock."
            : "Đã nhận trả hàng và hoàn tồn kho."
      );
      await refreshAll(statusFilter, dateRange.from, dateRange.to);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setExBusy(false);
    }
  }

  const inputClass =
    "h-9 w-full rounded-lg border border-border-strong/90 bg-surface px-3 text-xs text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15";

  const summary = salesData?.summary;
  const orders = useMemo(() => {
    const raw = salesData?.orders ?? [];
    if (!sort) return raw;
    const mul = sort.dir === "asc" ? 1 : -1;
    return [...raw].sort((a, b) => {
      switch (sort.key) {
        case "code":
          return (a.id - b.id) * mul;
        case "time":
          return a.sold_at.localeCompare(b.sold_at) * mul;
        case "qty":
          return (a.total_qty - b.total_qty) * mul;
        case "revenue":
          return (a.total_vnd - b.total_vnd) * mul;
        case "cost":
          return (a.total_cost_vnd - b.total_cost_vnd) * mul;
        case "profit":
          return (a.profit_vnd - b.profit_vnd) * mul;
        case "status":
          return a.status.localeCompare(b.status) * mul;
        default:
          return 0;
      }
    });
  }, [salesData, sort]);

  const cashTendered = parseVnd(cashTenderedInput);
  const cashChange = cashTendered - cartTotals.total;

  return (
    <div className="space-y-4">
      <PageHeader title={t.sales.title} subtitle={t.sales.subtitle} />

      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Split POS workspace: SKU picker + Active sale slip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Fast SKU picker — stretches smoothly to match right card height with zero bottom gap */}
        <section className="atelier-sheet flex flex-col rounded-2xl border border-border/90 bg-surface p-5 lg:col-span-7">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-3.5">
            <h3 className="font-display text-[16px] font-medium text-foreground">
              {t.sales.pickerTitle}
            </h3>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                aria-pressed={inStockOnly}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  inStockOnly
                    ? "border-accent-soft bg-accent-soft text-accent"
                    : "border-border-strong/90 bg-surface text-muted hover:bg-surface-hover hover:text-foreground"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    inStockOnly ? "bg-emerald-500" : "bg-muted/50"
                  }`}
                />
                <span>{lang === "en" ? "In stock" : "Còn hàng"}</span>
              </button>
              <div className="relative min-w-0 flex-1 sm:w-60 sm:flex-initial">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
                <input
                  ref={pickerRef}
                  className={`${inputClass} pl-8 ${singleQuickAddMatch ? "pr-14" : ""}`}
                  placeholder={t.sales.pickerSearch}
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && singleQuickAddMatch) {
                      e.preventDefault();
                      addToCart(singleQuickAddMatch);
                      setPickerSearch("");
                    }
                  }}
                />
                {singleQuickAddMatch && (
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
                    ↵ +1
                  </span>
                )}
              </div>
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
                const coverUrl = productCovers[sku.product_id];
                return (
                  <div
                    key={sku.variant_id}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/80 bg-surface-subtle">
                        {coverUrl ? (
                          <img
                            src={coverUrl}
                            alt={sku.product_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Tag className="h-3.5 w-3.5 text-muted/60" strokeWidth={1.6} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-foreground">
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
                          {sku.default_sale_price_vnd != null && sku.default_sale_price_vnd > 0 ? (
                            <span className="font-medium text-foreground">
                              {" "}· {formatVnd(sku.default_sale_price_vnd)}
                            </span>
                          ) : sku.last_unit_cost_vnd != null ? (
                            <span> · {formatVnd(sku.last_unit_cost_vnd)}</span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(sku)}
                      disabled={disabled}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:border-accent-soft hover:bg-accent-soft hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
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
        <section className="atelier-sheet flex flex-col justify-between rounded-2xl border border-border/90 bg-surface p-5 lg:col-span-5">
          <form onSubmit={handleCompleteSale} className="flex h-full flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-3.5">
                <div className="flex items-center gap-2">
                  <ShoppingBag
                    className="h-4 w-4 text-accent"
                    strokeWidth={1.75}
                  />
                  <h3 className="font-display text-[16px] font-medium text-foreground">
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

              {/* Cash tendered & change helper when paying by cash */}
              {paymentMethod === "cash" && cartTotals.total > 0 && (
                <div className="space-y-2 rounded-lg border border-border bg-surface-subtle/50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-muted">
                      {lang === "en" ? "Cash received (₫)" : "Khách đưa (₫)"}
                    </span>
                    <div className="flex items-center gap-1">
                      {[
                        { label: lang === "en" ? "Exact" : "Đủ", amount: cartTotals.total },
                        { label: "200k", amount: 200_000 },
                        { label: "500k", amount: 500_000 },
                        { label: "1tr", amount: 1_000_000 },
                      ].map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={() => setCashTenderedInput(String(q.amount))}
                          className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10.5px] font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      uiSize="sm"
                      inputMode="numeric"
                      className="font-mono tabular-nums"
                      value={cashTenderedInput}
                      onChange={(e) => setCashTenderedInput(e.target.value)}
                      placeholder={String(cartTotals.total)}
                    />
                    {cashTendered > 0 && (
                      <div className="shrink-0 text-right tabular-nums">
                        <span className="block text-[10px] text-muted">
                          {cashChange >= 0
                            ? lang === "en"
                              ? "Change"
                              : "Tiền thối"
                            : lang === "en"
                              ? "Short"
                              : "Còn thiếu"}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            cashChange >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {formatVnd(Math.abs(cashChange))}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy || cart.length === 0}
                className="btn-accent inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Receipt className="h-4 w-4" strokeWidth={1.75} />
                {t.sales.completeSale}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Unified hairline sales report strip */}
      <StatsStrip
        columns={4}
        items={[
          { label: t.sales.statOrders, value: summary?.order_count ?? 0 },
          { label: t.sales.statUnits, value: summary?.total_qty ?? 0 },
          {
            label: t.sales.statRevenue,
            value: formatVnd(summary?.total_revenue_vnd ?? 0),
          },
          {
            label: t.sales.statProfit,
            value: formatVnd(summary?.total_profit_vnd ?? 0),
            valueClassName: "text-emerald-700 dark:text-emerald-300",
          },
        ]}
      />

      {/* Sales history table — flush single-border card (no nested table frame) */}
      <section className="atelier-sheet overflow-hidden rounded-2xl border border-border/90 bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-accent" strokeWidth={1.75} />
            <h3 className="font-display text-[16px] font-medium text-foreground">
              {t.sales.historyTitle}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter value={dateRange} onChange={setDateRange} size="sm" />
            <div className="inline-flex h-8 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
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
            <TableLayoutPicker layout={salesLayout} />
          </div>
        </div>

        {orders.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            {t.sales.noHistory}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table
              style={{ width: `${salesLayout.totalWidth}px`, minWidth: "100%" }}
              className="atelier-table table-fixed"
            >
              <TableColGroup layout={salesLayout} />
              <thead>
                <tr className="border-b border-border bg-surface text-xs font-medium text-muted">
                  {salesLayout.visibleColumns.map((col) => (
                    <ResizableTh
                      key={col.key}
                      column={col}
                      layout={salesLayout}
                      draggingKey={dragCol}
                      onDragKeyChange={setDragCol}
                      sortable
                      sort={sort}
                      onSort={toggleSort}
                      className="px-4 py-2.5"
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
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-accent-soft"
                          : "hover:bg-surface-hover"
                      } ${isVoided ? "opacity-60" : ""}`}
                    >
                      {salesLayout.visibleColumns.map((col) => {
                        switch (col.key) {
                          case "code":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-4 py-2.5 font-mono text-xs font-semibold">
                                {o.invoice_code || `#${o.id}`}
                              </td>
                            );
                          case "time":
                            return (
                              <td key={col.key} className="truncate px-4 py-2.5 text-xs text-subtle">
                                <span className="whitespace-nowrap tabular-nums">
                                  {formatDateTime(o.sold_at, lang)}
                                </span>
                                {o.customer_name ? ` · ${o.customer_name}` : ""}
                                {o.note ? ` · ${o.note}` : ""}
                              </td>
                            );
                          case "qty":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                                {o.total_qty}
                              </td>
                            );
                          case "revenue":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums">
                                {formatVnd(o.total_vnd)}
                              </td>
                            );
                          case "cost":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted">
                                {formatVnd(o.total_cost_vnd)}
                              </td>
                            );
                          case "profit":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                                {isVoided ? "—" : formatVnd(o.profit_vnd)}
                              </td>
                            );
                          case "status":
                            return (
                              <td key={col.key} className="whitespace-nowrap px-4 py-2.5">
                                <StatusDot tone={isVoided ? "neutral" : "success"}>
                                  {isVoided ? t.sales.statusVoided : t.sales.statusCompleted}
                                </StatusDot>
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

      {/* Selected sale detail pop-up modal (Parisian Studio Folio Inspector) */}
      <Modal
        open={selectedDetail != null}
        onClose={() => {
          setSelectedDetail(null);
          setConfirmingVoidId(null);
        }}
        size="xl"
        bodyClassName="p-0"
        title={
          selectedDetail ? (
            <span className="inline-flex flex-wrap items-center gap-2.5">
              <span>
                {selectedDetail.order.invoice_code ||
                  t.sales.detailTitle(selectedDetail.order.id)}
              </span>
              <StatusDot
                tone={
                  selectedDetail.order.status === "voided" ? "neutral" : "success"
                }
              >
                {selectedDetail.order.status === "voided"
                  ? t.sales.statusVoided
                  : t.sales.statusCompleted}
              </StatusDot>
            </span>
          ) : (
            ""
          )
        }
        subtitle={
          selectedDetail ? (
            <span className="tabular-nums">
              {formatDateTime(selectedDetail.order.sold_at, lang)}
              {selectedDetail.order.promotion_name
                ? ` · ${selectedDetail.order.promotion_name}`
                : ""}
              {selectedDetail.order.note ? ` · ${selectedDetail.order.note}` : ""}
            </span>
          ) : undefined
        }
        headerActions={
          selectedDetail ? (
            <>
              <button
                type="button"
                onClick={() => setInvoiceDetail(selectedDetail)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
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
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {t.sales.confirmVoid}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingVoidId(selectedDetail.order.id)}
                    disabled={busy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {t.sales.voidSale}
                  </button>
                ))}
            </>
          ) : undefined
        }
      >
        {selectedDetail && (() => {
          const isVoided = selectedDetail.order.status === "voided";
          const orderMargin =
            !isVoided && selectedDetail.order.total_vnd > 0
              ? Math.round(
                  (selectedDetail.order.profit_vnd /
                    selectedDetail.order.total_vnd) *
                    100
                )
              : null;
          const totalItemsQty = selectedDetail.items.reduce(
            (s, it) => s + it.qty,
            0
          );
          const payLabel =
            selectedDetail.order.payment_method === "transfer"
              ? lang === "en"
                ? "Bank transfer"
                : "Chuyển khoản"
              : selectedDetail.order.payment_method === "card"
                ? lang === "en"
                  ? "Card"
                  : "Thẻ"
                : lang === "en"
                  ? "Cash"
                  : "Tiền mặt";

          return (
            <div>
              {/* Flush 4-column Studio KPI Strip */}
              <dl className="grid grid-cols-2 divide-y divide-border/75 border-b border-border/80 bg-surface-subtle/35 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {t.sales.totalCollect}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {formatVnd(selectedDetail.order.total_vnd)}
                  </dd>
                  <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                    {selectedDetail.order.discount_vnd > 0
                      ? `${lang === "en" ? "Discount" : "Đã giảm"} ${formatVnd(selectedDetail.order.discount_vnd)}`
                      : `${totalItemsQty} ${lang === "en" ? "items" : "sản phẩm"}`}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {t.sales.estCost}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-subtle">
                    {formatVnd(selectedDetail.order.total_cost_vnd)}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {lang === "en" ? "COGS snapshot" : "Giá vốn thời điểm bán"}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {t.sales.colProfit}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {isVoided ? "—" : formatVnd(selectedDetail.order.profit_vnd)}
                  </dd>
                  <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                    {orderMargin != null
                      ? `${lang === "en" ? "Margin" : "Biên lãi"} ${orderMargin}%`
                      : "—"}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <dt className="text-[11px] font-medium text-muted">
                    {lang === "en" ? "Customer & Payment" : "Khách & Thanh toán"}
                  </dt>
                  <dd className="mt-1 truncate text-[15px] font-semibold text-foreground">
                    {selectedDetail.order.customer_name ||
                      (lang === "en" ? "Walk-in" : "Khách lẻ")}
                  </dd>
                  <p className="mt-0.5 text-[11px] text-muted">{payLabel}</p>
                </div>
              </dl>

              {/* Flush Line Items Section */}
              <div className="flex items-center justify-between border-b border-border/75 px-6 py-3">
                <h4 className="font-display text-[15px] font-medium text-foreground">
                  {lang === "en" ? "Sold items" : "Chi tiết sản phẩm"}
                  <span className="ml-1.5 font-sans text-xs font-normal tabular-nums text-muted">
                    ({selectedDetail.items.length})
                  </span>
                </h4>
              </div>

              <div className="overflow-x-auto">
                <table className="atelier-table-sm min-w-[560px]">
                  <thead>
                    <tr>
                      <th className="pl-6!">{t.order.colProduct}</th>
                      <th>{t.order.colColorSize}</th>
                      <th className="text-right">{t.sales.colQty}</th>
                      <th className="text-right">{t.sales.unitPriceLabel}</th>
                      <th className="text-right">{t.inventory.colUnitCost}</th>
                      <th className="text-right">{t.sales.colProfit}</th>
                      {!isVoided && <th className="pr-6! text-right" />}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDetail.items.map((it) => (
                      <tr key={it.id}>
                        <td className="pl-6! font-medium text-foreground">
                          {it.product_name}
                        </td>
                        <td className="text-subtle">
                          {[it.color || "—", it.size].join(" / ")}
                        </td>
                        <td className="text-right tabular-nums">{it.qty}</td>
                        <td className="text-right tabular-nums">
                          {formatVnd(it.unit_sale_price_vnd)}
                        </td>
                        <td className="text-right tabular-nums text-muted">
                          {formatVnd(it.unit_cost_vnd_snapshot)}
                        </td>
                        <td className="text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                          {formatVnd(it.line_profit_vnd)}
                        </td>
                        {!isVoided && (
                          <td className="whitespace-nowrap pr-6! text-right">
                            <button
                              type="button"
                              onClick={() => openExchangeModal(it)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-[11px] font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                            >
                              <ArrowLeftRight className="h-3 w-3" strokeWidth={1.75} />
                              <span>{lang === "en" ? "Exchange / Return" : "Đổi / Trả"}</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-border/80 px-6 py-4">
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
            </div>
          );
        })()}
      </Modal>

      {/* Item Exchange / Return Modal */}
      <Modal
        open={exchangeItem != null}
        onClose={() => setExchangeItem(null)}
        size="md"
        title={lang === "en" ? "Exchange size or return item" : "Đổi size / Trả sản phẩm"}
        subtitle={
          exchangeItem
            ? `${exchangeItem.product_name} (${exchangeItem.color || "—"} / ${exchangeItem.size}) · ${lang === "en" ? "Bought" : "Đã mua"}: ${exchangeItem.qty}`
            : undefined
        }
      >
        {exchangeItem && (
          <form onSubmit={handleSubmitExchange} className="space-y-4">
            <div className="inline-flex h-9 w-full items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setExMode("exchange")}
                className={`flex h-full flex-1 items-center justify-center rounded-lg font-medium transition-all ${
                  exMode === "exchange"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? "Exchange for another size/SKU" : "Đổi sang size / mẫu khác"}
              </button>
              <button
                type="button"
                onClick={() => setExMode("return")}
                className={`flex h-full flex-1 items-center justify-center rounded-lg font-medium transition-all ${
                  exMode === "return"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? "Return & restock" : "Trả hàng (hoàn kho)"}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">
                  {lang === "en" ? "Quantity" : "Số lượng đổi / trả"}
                </span>
                <Input
                  type="number"
                  min={1}
                  max={exchangeItem.qty}
                  required
                  value={exQty}
                  onChange={(e) => setExQty(e.target.value)}
                  className="font-mono"
                />
              </div>

              {exMode === "exchange" ? (
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">
                    {lang === "en" ? "New unit price (₫)" : "Đơn giá món đổi (₫)"}
                  </span>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={exTargetPrice}
                    onChange={(e) => setExTargetPrice(e.target.value)}
                    className="font-mono"
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">
                    {lang === "en" ? "Refund estimate" : "Hoàn lại khách (ước tính)"}
                  </span>
                  <div className="flex h-9 items-center rounded-md border border-border bg-surface-subtle px-3 font-mono text-xs font-semibold tabular-nums text-foreground">
                    {formatVnd(
                      (Number.parseInt(exQty, 10) || 0) * exchangeItem.unit_sale_price_vnd
                    )}
                  </div>
                </div>
              )}
            </div>

            {exMode === "exchange" && (
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">
                  {lang === "en" ? "Replacement SKU (in stock)" : "Chọn size / mẫu đổi (đang còn kho)"}
                </span>
                <Select
                  value={exTargetVariantId}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setExTargetVariantId(nextId);
                    const found = exchangeCandidates.find((s) => s.variant_id === nextId);
                    if (found) {
                      setExTargetPrice(
                        String(found.default_sale_price_vnd ?? exchangeItem.unit_sale_price_vnd)
                      );
                    }
                  }}
                >
                  {exchangeCandidates.length === 0 ? (
                    <option value="">
                      {lang === "en" ? "No other in-stock SKU available" : "Không còn biến thể nào khác đang có tồn"}
                    </option>
                  ) : (
                    exchangeCandidates.map((s) => (
                      <option key={s.variant_id} value={s.variant_id}>
                        {s.product_name} ({s.color || "—"} / {s.size}) — Còn {s.stock_qty}
                      </option>
                    ))
                  )}
                </Select>
              </div>
            )}

            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Note (optional)" : "Ghi chú (tuỳ chọn)"}
              </span>
              <Input
                type="text"
                value={exNote}
                onChange={(e) => setExNote(e.target.value)}
                placeholder={
                  exMode === "exchange"
                    ? lang === "en"
                      ? "e.g., Customer swapped S -> M"
                      : "VD: Khách đổi size S sang M"
                    : lang === "en"
                      ? "e.g., Returned because of fit"
                      : "VD: Khách mặc không vừa"
                }
              />
            </div>

            {exMode === "exchange" && (
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface-subtle px-3.5 py-2.5 text-xs tabular-nums">
                <span className="text-muted">
                  {lang === "en" ? "Price difference" : "Chênh lệch thanh toán"}
                </span>
                {(() => {
                  const q = Math.max(0, Number.parseInt(exQty, 10) || 0);
                  const diff = q * (parseVnd(exTargetPrice) - exchangeItem.unit_sale_price_vnd);
                  if (diff === 0) {
                    return (
                      <span className="font-semibold text-foreground">
                        {lang === "en" ? "Even exchange (0 ₫)" : "Đổi ngang giá (0 ₫)"}
                      </span>
                    );
                  }
                  return (
                    <span
                      className={`font-semibold ${
                        diff > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {diff > 0
                        ? lang === "en"
                          ? `Customer pays +${formatVnd(diff)}`
                          : `Khách bù thêm +${formatVnd(diff)}`
                        : lang === "en"
                          ? `Refund customer ${formatVnd(-diff)}`
                          : `Hoàn lại khách ${formatVnd(-diff)}`}
                    </span>
                  );
                })()}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-border/80 pt-4">
              <button
                type="button"
                onClick={() => setExchangeItem(null)}
                className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                {lang === "en" ? "Cancel" : "Huỷ"}
              </button>
              <button
                type="submit"
                disabled={exBusy || (exMode === "exchange" && !exTargetVariantId)}
                className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
              >
                {exBusy
                  ? lang === "en"
                    ? "Processing..."
                    : "Đang xử lý..."
                  : exMode === "exchange"
                    ? lang === "en"
                      ? "Confirm exchange"
                      : "Xác nhận đổi hàng"
                    : lang === "en"
                      ? "Confirm return"
                      : "Xác nhận trả hàng"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <InvoiceModal
        detail={invoiceDetail}
        onClose={() => setInvoiceDetail(null)}
      />
    </div>
  );
}
