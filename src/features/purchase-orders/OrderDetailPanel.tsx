import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Grid3X3,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Tag,
  TicketPercent,
  Trash2,
  X,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { TrackingCode } from "@/features/batches/api";
import { listProducts, ProductWithVariants } from "@/features/products/api";
import { useI18n } from "@/lib/i18n";
import { estimateFxFeeVnd, usePreferences } from "@/lib/preferences";
import {
  extractErrorMessage,
  fenToInput,
  formatBpsPercent,
  formatCnyFromFen,
  formatVnd,
  parseCnyToFen,
  parseVnd,
} from "@/lib/format";
import { BulkSkuMatrix } from "./BulkSkuMatrix";
import {
  PurchaseOrderDetail,
  PurchaseOrderItemView,
  addOrderItem,
  deleteOrderItem,
  deletePurchaseOrder,
  duplicatePurchaseOrder,
  getOrderDetail,
  replaceOrderDiscounts,
  updateOrderItem,
  updatePurchaseOrder,
} from "./api";

interface OrderDetailPanelProps {
  orderId: number;
  trackingCodes: TrackingCode[];
  onClose: () => void;
  onChanged: () => void;
  onSelectOrder?: (orderId: number) => void;
}

interface DiscountDraft {
  discount_type: string;
  amount: string;
  note: string;
}

export function OrderDetailPanel({
  orderId,
  trackingCodes,
  onClose,
  onChanged,
  onSelectOrder,
}: OrderDetailPanelProps) {
  const { t, lang } = useI18n();
  const { prefs } = usePreferences();
  const toast = useToast();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [detail, setDetail] = useState<PurchaseOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [addMode, setAddMode] = useState<"single" | "matrix">("single");

  // Order header form state
  const [shopOrderCode, setShopOrderCode] = useState("");
  const [shopName, setShopName] = useState("");
  const [status, setStatus] = useState("ordered");
  const [trackingCodeId, setTrackingCodeId] = useState<string>("");
  const [paidVnd, setPaidVnd] = useState("");
  const [paymentFeeVnd, setPaymentFeeVnd] = useState("");
  const [domesticShip, setDomesticShip] = useState("");
  const [transitShipCny, setTransitShipCny] = useState("");
  const [transitShipVnd, setTransitShipVnd] = useState("");
  const [weightG, setWeightG] = useState("");
  const [actualWeightG, setActualWeightG] = useState("");
  const [dimensionsCm, setDimensionsCm] = useState("");
  const [sellerNote, setSellerNote] = useState("");

  const [discounts, setDiscounts] = useState<DiscountDraft[]>([]);
  const [activeTab, setActiveTab] = useState<"items" | "info" | "extras">("items");

  // Inline edit state for an existing SKU item
  const [catalogProducts, setCatalogProducts] = useState<ProductWithVariants[]>([]);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editProductName, setEditProductName] = useState("");
  const [editColor, setEditColor] = useState("");
  const [editSize, setEditSize] = useState("");
  const [editQty, setEditQty] = useState("");
  const [editOrigCny, setEditOrigCny] = useState("");
  const [editDiscCny, setEditDiscCny] = useState("");
  const [editItemStatus, setEditItemStatus] = useState("ok");
  const [editItemNote, setEditItemNote] = useState("");

  useEffect(() => {
    void listProducts("")
      .then(setCatalogProducts)
      .catch(() => {});
  }, [orderId]);

  // Quick single-SKU add form
  const [itemName, setItemName] = useState("");
  const [itemColor, setItemColor] = useState("");
  const [itemSize, setItemSize] = useState("Freesize");
  const [itemQty, setItemQty] = useState("1");
  const [itemPrice, setItemPrice] = useState("");
  const [itemDiscounted, setItemDiscounted] = useState("");
  const [itemStatus, setItemStatus] = useState("ok");
  const [itemNote, setItemNote] = useState("");

  const itemStatusLabel = (s: string) => {
    switch (s) {
      case "ok":
        return t.status.itemOk;
      case "defective":
        return t.status.itemDefective;
      case "missing":
        return t.status.itemMissing;
      case "cancelled":
        return t.status.itemCancelled;
      default:
        return s;
    }
  };

  function syncForm(d: PurchaseOrderDetail) {
    setDetail(d);
    setShopOrderCode(d.order.shop_order_code ?? "");
    setShopName(d.order.shop_name ?? "");
    setStatus(d.order.status);
    setTrackingCodeId(d.order.tracking_code_id ? String(d.order.tracking_code_id) : "");
    setPaidVnd(String(d.order.paid_vnd || ""));
    setPaymentFeeVnd(String(d.order.payment_fee_vnd || ""));
    setDomesticShip(fenToInput(d.order.domestic_shipping_cny_fen));
    setTransitShipCny(fenToInput(d.order.transit_shipping_cny_fen));
    setTransitShipVnd(String(d.order.transit_shipping_vnd || ""));
    setWeightG(d.order.weight_g ? String(d.order.weight_g) : "");
    setActualWeightG(d.order.actual_weight_g ? String(d.order.actual_weight_g) : "");
    setDimensionsCm(d.order.dimensions_cm ?? "");
    setSellerNote(d.order.seller_note ?? "");
    setDiscounts(
      d.discounts.map((x) => ({
        discount_type: x.discount_type,
        amount: fenToInput(x.amount_cny_fen),
        note: x.note ?? "",
      }))
    );
  }

  async function load() {
    setLoading(true);
    setError(null);
    setEditingItemId(null);
    try {
      const d = await getOrderDetail(orderId);
      syncForm(d);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [orderId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSaveOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updatePurchaseOrder(orderId, {
        batch_id: detail.order.batch_id,
        tracking_code_id: trackingCodeId ? Number(trackingCodeId) : null,
        shop_order_code: shopOrderCode || null,
        shop_name: shopName || null,
        status,
        paid_vnd: parseVnd(paidVnd),
        payment_fee_vnd: parseVnd(paymentFeeVnd),
        domestic_shipping_cny_fen: parseCnyToFen(domesticShip),
        transit_shipping_cny_fen: parseCnyToFen(transitShipCny),
        transit_shipping_vnd: parseVnd(transitShipVnd),
        weight_g: weightG.trim() ? Number.parseInt(weightG, 10) || null : null,
        actual_weight_g: actualWeightG.trim()
          ? Number.parseInt(actualWeightG, 10) || null
          : null,
        dimensions_cm: dimensionsCm.trim() || null,
        seller_note: sellerNote || null,
      });
      syncForm(updated);
      setNotice(t.order.savedOrder);
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateOrder() {
    setBusy(true);
    setError(null);
    try {
      const cloned = await duplicatePurchaseOrder(orderId);
      onChanged();
      onSelectOrder?.(cloned.order.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDiscounts() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = discounts
        .map((d) => ({
          discount_type: d.discount_type,
          amount_cny_fen: parseCnyToFen(d.amount),
          note: d.note.trim() || null,
        }))
        .filter((d) => d.amount_cny_fen > 0);
      const updated = await replaceOrderDiscounts(orderId, payload);
      syncForm(updated);
      setNotice(t.order.savedDiscounts);
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function startEditItem(it: PurchaseOrderItemView) {
    setEditingItemId(it.id);
    setEditProductName(it.product_name);
    setEditColor(it.color);
    setEditSize(it.size);
    setEditQty(String(it.qty));
    setEditOrigCny(fenToInput(it.unit_price_cny_fen));
    setEditDiscCny(fenToInput(it.unit_discounted_cny_fen));
    setEditItemStatus(it.item_status);
    setEditItemNote(it.quality_note ?? "");
  }

  async function handleSaveEditItem(itemId: number) {
    const trimmedName = editProductName.trim();
    if (!trimmedName) {
      setError(t.order.itemNameErr);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const origFen = parseCnyToFen(editOrigCny);
      const discFen = editDiscCny.trim() ? parseCnyToFen(editDiscCny) : origFen;
      const matched = catalogProducts.find(
        (p) => p.product.name.trim().toLowerCase() === trimmedName.toLowerCase()
      );
      const updated = await updateOrderItem(itemId, {
        product_id: matched ? matched.product.id : undefined,
        product_name: matched ? undefined : trimmedName,
        color: editColor.trim(),
        size: editSize.trim() || "Freesize",
        qty: Math.max(1, Number.parseInt(editQty, 10) || 1),
        unit_price_cny_fen: origFen,
        unit_discounted_cny_fen: discFen,
        item_status: editItemStatus,
        quality_note: editItemNote.trim() || null,
      });
      syncForm(updated);
      setEditingItemId(null);
      if (!matched) {
        void listProducts("").then(setCatalogProducts).catch(() => {});
      }
      setNotice(lang === "en" ? "Updated SKU line and recalculated costs." : "Đã cập nhật dòng SKU và tính lại giá vốn.");
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    if (!itemName.trim()) {
      setError(t.order.itemNameErr);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const priceFen = parseCnyToFen(itemPrice);
      const discFen = itemDiscounted.trim() ? parseCnyToFen(itemDiscounted) : priceFen;
      const updated = await addOrderItem({
        order_id: orderId,
        product_name: itemName.trim(),
        color: itemColor.trim() || "",
        size: itemSize.trim() || "Freesize",
        qty: Math.max(1, Number.parseInt(itemQty, 10) || 1),
        unit_price_cny_fen: priceFen,
        unit_discounted_cny_fen: discFen,
        item_status: itemStatus,
        quality_note: itemNote.trim() || null,
      });
      syncForm(updated);
      setItemName("");
      setItemColor("");
      setItemQty("1");
      setItemPrice("");
      setItemDiscounted("");
      setItemNote("");
      setNotice(t.order.addedItem);
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteItem(itemId: number) {
    setBusy(true);
    setError(null);
    try {
      const updated = await deleteOrderItem(itemId);
      syncForm(updated);
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteOrder() {
    setBusy(true);
    setError(null);
    try {
      await deletePurchaseOrder(orderId);
      setConfirmDeleteOpen(false);
      toast.success(lang === "en" ? "Shop order deleted." : "Đã xoá đơn shop.");
      onChanged();
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
      setBusy(false);
    }
  }

  const inputClass =
    "h-9 w-full rounded-lg border border-border-strong/90 bg-surface px-3 text-xs text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15";

  const baseRate = detail?.pricing.exchange_rate_base_vnd ?? 0;

  return (
    <Modal
      open={true}
      onClose={onClose}
      size="2xl"
      bodyClassName="p-0"
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{detail?.order.shop_name || t.order.defaultTitle}</span>
          {detail?.order.shop_order_code ? (
            <span className="font-mono text-xs font-normal text-muted">
              #{detail.order.shop_order_code}
            </span>
          ) : null}
        </span>
      }
      subtitle={
        detail?.order.weight_share_bps != null
          ? t.order.weightShare(formatBpsPercent(detail.order.weight_share_bps))
          : undefined
      }
      headerActions={
        <>
          <button
            type="button"
            onClick={() => void handleDuplicateOrder()}
            disabled={busy}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            {lang === "en" ? "Duplicate" : "Nhân bản"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            disabled={busy}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t.order.deleteOrder}
          </button>
        </>
      }
    >
      {loading || !detail ? (
        <p className="py-10 text-center text-sm text-muted">
          {t.order.loading}
        </p>
      ) : (
        <div>
          {/* Flat hairline pricing strip + focused 3-tab switcher */}
          <div className="border-b border-border bg-surface-subtle/40 px-5 pt-3.5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 pb-3.5 text-xs sm:grid-cols-5">
              <div>
                <dt className="text-[11px] text-muted">{t.order.netOrderCny}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                  {formatCnyFromFen(detail.pricing.net_order_cny_fen)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">
                  {lang === "en" ? "Net paid (excl. fee)" : "Quy đổi chưa phí CĐ"}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                  {formatVnd(detail.pricing.net_paid_vnd)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">{t.order.rateBase}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                  {baseRate > 0 ? formatVnd(baseRate) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">{t.order.rateEffective}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                  {detail.pricing.exchange_rate_effective_vnd > 0
                    ? formatVnd(detail.pricing.exchange_rate_effective_vnd)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">{t.order.totalCostVnd}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-accent">
                  {formatVnd(detail.pricing.total_cost_vnd)}
                </dd>
              </div>
            </dl>

            <div className="-mb-px flex items-center gap-5 text-xs">
              {(
                [
                  {
                    id: "items",
                    label: `${lang === "en" ? "Items / SKU" : "Sản phẩm / SKU"} (${detail.items.length})`,
                  },
                  {
                    id: "info",
                    label: lang === "en" ? "Order & Shipping" : "Thông tin & Cước",
                  },
                  {
                    id: "extras",
                    label: `${lang === "en" ? "Vouchers & Receipts" : "Voucher & Chứng từ"}${discounts.length > 0 ? ` (${discounts.length})` : ""}`,
                  },
                ] as const
              ).map((tabItem) => {
                const isActive = activeTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setActiveTab(tabItem.id)}
                    className={`border-b-2 pb-2.5 font-medium transition-colors ${
                      isActive
                        ? "border-[var(--accent)] text-foreground"
                        : "border-transparent text-muted hover:text-foreground"
                    }`}
                  >
                    {tabItem.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div key={activeTab} className="animate-view-in space-y-4 p-5">
            {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
            {error && <AlertBanner tone="error">{error}</AlertBanner>}

            {/* TAB 2: Order Info & Shipping */}
            {activeTab === "info" && (
              <form onSubmit={handleSaveOrder} className="space-y-5">
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-foreground">
                    {lang === "en" ? "Order & Payment" : "Đơn hàng & Thanh toán"}
                  </p>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.shopName}</label>
                      <input
                        className={inputClass}
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder="Taozi"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.shopOrderCode}</label>
                      <input
                        className={`${inputClass} font-mono`}
                        value={shopOrderCode}
                        onChange={(e) => setShopOrderCode(e.target.value)}
                        placeholder="331701448..."
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.status}</label>
                      <Select
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                      >
                        <option value="ordered">{t.status.ordered}</option>
                        <option value="in_transit">{t.status.in_transit}</option>
                        <option value="received">{t.status.received}</option>
                        <option value="cancelled">{t.status.cancelled}</option>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.tracking}</label>
                      <Select
                        value={trackingCodeId}
                        onChange={(e) => setTrackingCodeId(e.target.value)}
                      >
                        <option value="">{t.order.noTracking}</option>
                        {trackingCodes.map((tc) => (
                          <option key={tc.id} value={tc.id}>
                            {tc.sub_batch ? `${tc.sub_batch} · ` : ""}
                            {tc.tracking_code}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.paidVnd}</label>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={paidVnd}
                        onChange={(e) => setPaidVnd(e.target.value)}
                        placeholder="465786"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <div className="flex h-4 items-center justify-between gap-2">
                        <label className="truncate font-medium text-subtle">
                          {t.order.paymentFeeVnd}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const est = estimateFxFeeVnd(
                              parseVnd(paidVnd),
                              prefs.defaultFxFeePercent
                            );
                            if (est > 0) setPaymentFeeVnd(String(est));
                          }}
                          className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-accent hover:underline"
                          title={lang === "en" ? "Auto-fill using default FX fee %" : "Tự tính theo % phí mặc định"}
                        >
                          <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                          {prefs.defaultFxFeePercent}%
                        </button>
                      </div>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={paymentFeeVnd}
                        onChange={(e) => setPaymentFeeVnd(e.target.value)}
                        placeholder="13567"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.domesticShip}</label>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={domesticShip}
                        onChange={(e) => setDomesticShip(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">
                        {lang === "en" ? "Billable weight (g)" : "Cân tính cước (g)"}
                      </label>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={weightG}
                        onChange={(e) => setWeightG(e.target.value)}
                        placeholder="4436"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-xs font-semibold text-foreground">
                    {lang === "en" ? "Transit Shipping & Parcel" : "Vận chuyển trung chuyển & Ghi chú"}
                  </p>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.transitShipCny}</label>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={transitShipCny}
                        onChange={(e) => setTransitShipCny(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">{t.order.transitShipVnd}</label>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={transitShipVnd}
                        onChange={(e) => setTransitShipVnd(e.target.value)}
                        placeholder="0"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">
                        {lang === "en" ? "Actual weight (g)" : "Cân thực tế (g)"}
                      </label>
                      <input
                        className={`${inputClass} tabular-nums`}
                        value={actualWeightG}
                        onChange={(e) => setActualWeightG(e.target.value)}
                        placeholder="2640"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="h-4 font-medium text-subtle">
                        {lang === "en" ? "Parcel size (cm)" : "Kích thước kiện (cm)"}
                      </label>
                      <input
                        className={inputClass}
                        value={dimensionsCm}
                        onChange={(e) => setDimensionsCm(e.target.value)}
                        placeholder="52x46x11cm"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5 text-xs sm:col-span-2 lg:col-span-4">
                      <label className="h-4 font-medium text-subtle">{t.order.sellerNote}</label>
                      <input
                        className={inputClass}
                        value={sellerNote}
                        onChange={(e) => setSellerNote(e.target.value)}
                        placeholder={t.order.sellerNotePlaceholder}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end border-t border-border pt-3.5">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-medium disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {t.order.saveOrder}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 3: Vouchers & Receipts */}
            {activeTab === "extras" && (
              <div className="space-y-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TicketPercent className="h-4 w-4 text-accent" strokeWidth={1.75} />
                      <h4 className="text-sm font-semibold text-foreground">
                        {t.order.discountsTitle}
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDiscounts((prev) => [
                            ...prev,
                            { discount_type: "voucher", amount: "", note: "" },
                          ])
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {t.order.addDiscount}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveDiscounts}
                        disabled={busy}
                        className="btn-accent inline-flex h-8 items-center gap-1 rounded-md px-3 text-xs font-medium disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {t.order.saveDiscounts}
                      </button>
                    </div>
                  </div>

                  {discounts.length === 0 ? (
                    <p className="mt-2.5 text-xs text-muted">
                      {t.order.noDiscounts}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {discounts.map((d, idx) => (
                        <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                          <div className="w-36 shrink-0">
                            <Select
                              uiSize="sm"
                              value={d.discount_type}
                              onChange={(e) =>
                                setDiscounts((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, discount_type: e.target.value } : x
                                  )
                                )
                              }
                            >
                              <option value="voucher">{t.order.discountVoucher}</option>
                              <option value="shipping">{t.order.discountShipping}</option>
                              <option value="other">{t.order.discountOther}</option>
                            </Select>
                          </div>
                          <input
                            className="h-8 w-28 rounded-md border border-border-strong bg-surface px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-accent"
                            placeholder="14.40"
                            value={d.amount}
                            onChange={(e) =>
                              setDiscounts((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, amount: e.target.value } : x
                                )
                              )
                            }
                          />
                          <input
                            className="h-8 min-w-[140px] flex-1 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-foreground outline-none focus:border-accent"
                            placeholder={t.order.discountNotePlaceholder}
                            value={d.note}
                            onChange={(e) =>
                              setDiscounts((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, note: e.target.value } : x
                                )
                              )
                            }
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDiscounts((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                            aria-label={t.order.deleteOrder}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Order Receipts / Bill Screenshots */}
                <div className="border-t border-border pt-4">
                  <AttachmentGallery
                    entityType="purchase_order"
                    entityId={orderId}
                    compact
                  />
                </div>
              </div>
            )}

            {/* TAB 1: SKU items + Unified Single / Matrix Composer */}
            {activeTab === "items" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-accent" strokeWidth={1.75} />
                    <h4 className="font-display text-[15.5px] font-medium text-foreground">
                      {t.order.itemsTitle(detail.items.length)}
                    </h4>
                  </div>
                  <div className="inline-flex h-8 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setAddMode("single")}
                      className={`inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 font-medium transition-all ${
                        addMode === "single"
                          ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{lang === "en" ? "Single SKU" : "Thêm lẻ 1 SKU"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode("matrix")}
                      className={`inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 font-medium transition-all ${
                        addMode === "matrix"
                          ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      <Grid3X3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{lang === "en" ? "Color × Size Matrix" : "Ma trận Màu × Size"}</span>
                    </button>
                  </div>
                </div>

            {detail.items.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="atelier-table-sm min-w-[820px]">
                  <thead>
                    <tr className="border-b border-border bg-surface text-muted">
                      <th className="px-3 py-2 font-medium">{t.order.colProduct}</th>
                      <th className="px-3 py-2 font-medium">{t.order.colColorSize}</th>
                      <th className="px-3 py-2 text-right font-medium">{t.order.colQty}</th>
                      <th className="px-3 py-2 text-right font-medium">{t.order.colOrigCny}</th>
                      <th className="px-3 py-2 text-right font-medium">{t.order.colDiscCny}</th>
                      <th className="px-3 py-2 text-right font-medium">
                        {lang === "en" ? "Clothing (₫)" : "Giá áo QĐ (₫)"}
                      </th>
                      <th className="px-3 py-2 text-right font-medium">{t.order.colUnitOrig}</th>
                      <th className="px-3 py-2 text-right font-medium">{t.order.colUnitNet}</th>
                      <th className="px-3 py-2 font-medium">{t.order.colNote}</th>
                      <th className="w-16 px-2.5 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.items.map((it) => {
                      const isEditing = editingItemId === it.id;
                      const unitOrig =
                        it.allocated_cost_vnd_original != null
                          ? Math.round(it.allocated_cost_vnd_original / Math.max(1, it.qty))
                          : null;
                      const unitNet =
                        it.allocated_cost_vnd_net != null
                          ? Math.round(it.allocated_cost_vnd_net / Math.max(1, it.qty))
                          : null;
                      const clothingNetVnd =
                        baseRate > 0
                          ? Math.round((it.unit_discounted_cny_fen * it.qty * baseRate) / 100)
                          : null;

                      if (isEditing) {
                        return (
                          <tr key={it.id} className="bg-surface-subtle">
                            <td className="px-2 py-2">
                              <input
                                list={`po-product-list-${orderId}`}
                                value={editProductName}
                                onChange={(e) => setEditProductName(e.target.value)}
                                placeholder={t.order.colProduct}
                                className="w-40 rounded border border-border-strong bg-surface px-2 py-0.5 text-xs font-medium text-foreground outline-none focus:border-accent"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <div className="flex items-center gap-1">
                                <input
                                  value={editColor}
                                  onChange={(e) => setEditColor(e.target.value)}
                                  placeholder={t.order.colorPlaceholder}
                                  className="w-20 rounded border border-border-strong bg-surface px-1.5 py-0.5 text-xs text-foreground outline-none focus:border-accent"
                                />
                                <input
                                  value={editSize}
                                  onChange={(e) => setEditSize(e.target.value)}
                                  placeholder={t.order.sizePlaceholder}
                                  className="w-16 rounded border border-border-strong bg-surface px-1.5 py-0.5 text-xs text-foreground outline-none focus:border-accent"
                                />
                              </div>
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={1}
                                value={editQty}
                                onChange={(e) => setEditQty(e.target.value)}
                                className="w-14 rounded border border-border-strong bg-surface px-1.5 py-0.5 text-right tabular-nums"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                value={editOrigCny}
                                onChange={(e) => setEditOrigCny(e.target.value)}
                                className="w-16 rounded border border-border-strong bg-surface px-1.5 py-0.5 text-right tabular-nums"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                value={editDiscCny}
                                onChange={(e) => setEditDiscCny(e.target.value)}
                                className="w-16 rounded border border-border-strong bg-surface px-1.5 py-0.5 text-right tabular-nums"
                              />
                            </td>
                            <td colSpan={3} className="px-2 py-2">
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={editItemStatus}
                                  onChange={(e) => setEditItemStatus(e.target.value)}
                                  className="appearance-none rounded border border-border-strong bg-surface px-2 py-0.5 text-foreground"
                                >
                                  <option value="ok">{t.status.itemOk}</option>
                                  <option value="defective">{t.status.itemDefective}</option>
                                  <option value="missing">{t.status.itemMissing}</option>
                                  <option value="cancelled">{t.status.itemCancelled}</option>
                                </select>
                                <input
                                  value={editItemNote}
                                  onChange={(e) => setEditItemNote(e.target.value)}
                                  placeholder={t.order.colNote}
                                  className="min-w-0 flex-1 rounded border border-border-strong bg-surface px-1.5 py-0.5"
                                />
                              </div>
                            </td>
                            <td colSpan={2} className="px-2.5 py-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEditItem(it.id)}
                                  disabled={busy}
                                  className="rounded bg-emerald-600 p-1 text-white hover:bg-emerald-700"
                                  aria-label="Save"
                                >
                                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingItemId(null)}
                                  className="rounded border border-border-strong p-1 text-muted"
                                  aria-label="Cancel"
                                >
                                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={it.id} className="transition-colors hover:bg-surface-hover">
                          <td className="px-3 py-2 font-medium text-foreground">
                            {it.product_name}
                          </td>
                          <td className="px-3 py-2 text-subtle">
                            {[it.color || "—", it.size].join(" / ")}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{it.qty}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatCnyFromFen(it.unit_price_cny_fen)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatCnyFromFen(it.unit_discounted_cny_fen)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted">
                            {formatVnd(clothingNetVnd)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted">
                            {formatVnd(unitOrig)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-accent tabular-nums">
                            {formatVnd(unitNet)}
                          </td>
                          <td className="px-3 py-2 text-muted">
                            {it.item_status !== "ok"
                              ? `${itemStatusLabel(it.item_status)}${it.quality_note ? `: ${it.quality_note}` : ""}`
                              : it.quality_note || "—"}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => startEditItem(it)}
                                disabled={busy}
                                className="rounded p-1 text-muted hover:bg-surface-hover hover:text-foreground"
                                aria-label="Edit SKU"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(it.id)}
                                disabled={busy}
                                className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                                aria-label="Delete SKU"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Shared autocomplete datalist of existing catalog products */}
            <datalist id={`po-product-list-${orderId}`}>
              {catalogProducts.map((p) => (
                <option key={p.product.id} value={p.product.name} />
              ))}
            </datalist>

            {/* Unified Add SKU Composer: mutually exclusive Single vs Matrix (zero duplication) */}
            <div className="rounded-xl border border-border bg-surface-subtle/50 p-4">
              {addMode === "matrix" ? (
                <BulkSkuMatrix
                  orderId={orderId}
                  catalogProducts={catalogProducts}
                  onAdded={(updated, count) => {
                    syncForm(updated);
                    setNotice(null);
                    void listProducts("").then(setCatalogProducts).catch(() => {});
                    toast.success(
                      lang === "en"
                        ? `Added ${count} SKU lines and reallocated unit costs.`
                        : `Đã thêm hàng loạt ${count} dòng SKU và phân bổ lại giá vốn.`
                    );
                    onChanged();
                  }}
                />
              ) : (
                <form onSubmit={handleAddItem} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                    <div className="col-span-2 flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {t.order.colProduct} *
                      </span>
                      <input
                        list={`po-product-list-${orderId}`}
                        className={inputClass}
                        placeholder={t.order.itemNamePlaceholder}
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {t.order.colorPlaceholder}
                      </span>
                      <input
                        className={inputClass}
                        placeholder={lang === "en" ? "White" : "Trắng"}
                        value={itemColor}
                        onChange={(e) => setItemColor(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {t.order.sizePlaceholder}
                      </span>
                      <input
                        className={inputClass}
                        placeholder="S / M / Freesize"
                        value={itemSize}
                        onChange={(e) => setItemSize(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {t.order.colQty}
                      </span>
                      <input
                        className={`${inputClass} tabular-nums`}
                        type="number"
                        min={1}
                        value={itemQty}
                        onChange={(e) => setItemQty(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {t.order.colOrigCny}
                      </span>
                      <input
                        className={`${inputClass} tabular-nums`}
                        placeholder="0.00"
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {t.order.colDiscCny}
                      </span>
                      <input
                        className={`${inputClass} tabular-nums`}
                        placeholder={itemPrice || "0.00"}
                        value={itemDiscounted}
                        onChange={(e) => setItemDiscounted(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {lang === "en" ? "Status" : "Tình trạng"}
                      </span>
                      <Select
                        value={itemStatus}
                        onChange={(e) => setItemStatus(e.target.value)}
                      >
                        <option value="ok">{t.status.itemOk}</option>
                        <option value="defective">{t.status.itemDefective}</option>
                        <option value="missing">{t.status.itemMissing}</option>
                        <option value="cancelled">{t.status.itemCancelled}</option>
                      </Select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      className={`${inputClass} min-w-0 flex-1`}
                      placeholder={t.order.qualityNotePlaceholder}
                      value={itemNote}
                      onChange={(e) => setItemNote(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-accent inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>{t.order.addSku}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteOrder}
        busy={busy}
        title={lang === "en" ? "Delete shop order?" : "Xoá đơn hàng shop?"}
        description={
          lang === "en"
            ? `Permanently delete "${detail?.order.shop_name || t.order.defaultTitle}" and reverse any imported stock from this order?`
            : `Xoá vĩnh viễn đơn "${detail?.order.shop_name || t.order.defaultTitle}" và hoàn trả số lượng tồn kho đã nhập từ đơn này?`
        }
        confirmLabel={t.order.deleteOrder}
      />
    </Modal>
  );
}
