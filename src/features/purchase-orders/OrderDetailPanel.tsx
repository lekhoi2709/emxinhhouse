import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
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
import { TrackingCode } from "@/features/batches/api";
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

  const [detail, setDetail] = useState<PurchaseOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showMatrix, setShowMatrix] = useState(false);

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

  // Inline edit state for an existing SKU item
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editOrigCny, setEditOrigCny] = useState("");
  const [editDiscCny, setEditDiscCny] = useState("");
  const [editItemStatus, setEditItemStatus] = useState("ok");
  const [editItemNote, setEditItemNote] = useState("");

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
    setEditQty(String(it.qty));
    setEditOrigCny(fenToInput(it.unit_price_cny_fen));
    setEditDiscCny(fenToInput(it.unit_discounted_cny_fen));
    setEditItemStatus(it.item_status);
    setEditItemNote(it.quality_note ?? "");
  }

  async function handleSaveEditItem(itemId: number) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const origFen = parseCnyToFen(editOrigCny);
      const discFen = editDiscCny.trim() ? parseCnyToFen(editDiscCny) : origFen;
      const updated = await updateOrderItem(itemId, {
        qty: Math.max(1, Number.parseInt(editQty, 10) || 1),
        unit_price_cny_fen: origFen,
        unit_discounted_cny_fen: discFen,
        item_status: editItemStatus,
        quality_note: editItemNote.trim() || null,
      });
      syncForm(updated);
      setEditingItemId(null);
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
      onChanged();
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-sm text-[#1f1d1b] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee]";

  const baseRate = detail?.pricing.exchange_rate_base_vnd ?? 0;

  return (
    <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece7e1] pb-3.5 dark:border-[#2b2825]">
        <div>
          <h3 className="text-base font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
            {detail?.order.shop_name || t.order.defaultTitle}
            {detail?.order.shop_order_code ? (
              <span className="ml-2 font-mono text-xs font-normal text-[#756d65] dark:text-[#9c948b]">
                #{detail.order.shop_order_code}
              </span>
            ) : null}
          </h3>
          {detail?.order.weight_share_bps != null && (
            <p className="mt-0.5 text-xs text-[#6f6861] tabular-nums dark:text-[#9c948b]">
              {t.order.weightShare(formatBpsPercent(detail.order.weight_share_bps))}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDuplicateOrder()}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] px-2.5 py-1.5 text-xs font-medium text-[#4a4540] transition hover:bg-[#f5f2ee] disabled:opacity-50 dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            {lang === "en" ? "Duplicate" : "Nhân bản"}
          </button>
          <button
            type="button"
            onClick={handleDeleteOrder}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900/70 dark:text-red-300 dark:hover:bg-red-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t.order.deleteOrder}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] px-2.5 py-1.5 text-xs font-medium text-[#4a4540] transition hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t.order.closeEsc}
          </button>
        </div>
      </div>

      {loading || !detail ? (
        <p className="py-6 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.order.loading}
        </p>
      ) : (
        <div className="mt-4 space-y-6">
          {notice && (
            <p className="inline-flex w-full items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{notice}</span>
            </p>
          )}
          {error && (
            <p className="inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </p>
          )}

          {/* Full Sheet-1 pricing summary strip */}
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-[#f7f4f0] p-3.5 text-sm sm:grid-cols-5 dark:bg-[#22201d]">
            <div>
              <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                {t.order.netOrderCny}
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {formatCnyFromFen(detail.pricing.net_order_cny_fen)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                {lang === "en" ? "Net paid (excl. fee)" : "Quy đổi chưa phí CĐ"}
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {formatVnd(detail.pricing.net_paid_vnd)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                {t.order.rateBase}
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {baseRate > 0 ? formatVnd(baseRate) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                {t.order.rateEffective}
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {detail.pricing.exchange_rate_effective_vnd > 0
                  ? formatVnd(detail.pricing.exchange_rate_effective_vnd)
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                {t.order.totalCostVnd}
              </dt>
              <dd className="mt-0.5 font-semibold text-accent tabular-nums">
                {formatVnd(detail.pricing.total_cost_vnd)}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleSaveOrder} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.shopName}</span>
                <input
                  className={inputClass}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Taozi"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.shopOrderCode}</span>
                <input
                  className={`${inputClass} font-mono`}
                  value={shopOrderCode}
                  onChange={(e) => setShopOrderCode(e.target.value)}
                  placeholder="331701448..."
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.status}</span>
                <select
                  className={inputClass}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="ordered">{t.status.ordered}</option>
                  <option value="in_transit">{t.status.in_transit}</option>
                  <option value="received">{t.status.received}</option>
                  <option value="cancelled">{t.status.cancelled}</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.tracking}</span>
                <select
                  className={inputClass}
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
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.paidVnd}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={paidVnd}
                  onChange={(e) => setPaidVnd(e.target.value)}
                  placeholder="465786"
                />
              </label>
              <div className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <div className="flex items-center justify-between">
                  <span>{t.order.paymentFeeVnd}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const est = estimateFxFeeVnd(
                        parseVnd(paidVnd),
                        prefs.defaultFxFeePercent
                      );
                      if (est > 0) setPaymentFeeVnd(String(est));
                    }}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-accent hover:underline"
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
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.domesticShip}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={domesticShip}
                  onChange={(e) => setDomesticShip(e.target.value)}
                  placeholder="0.00"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{lang === "en" ? "Billable weight (g)" : "Cân tính cước (g)"}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={weightG}
                  onChange={(e) => setWeightG(e.target.value)}
                  placeholder="4436"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.transitShipCny}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={transitShipCny}
                  onChange={(e) => setTransitShipCny(e.target.value)}
                  placeholder="0.00"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.transitShipVnd}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={transitShipVnd}
                  onChange={(e) => setTransitShipVnd(e.target.value)}
                  placeholder="0"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{lang === "en" ? "Actual weight (g)" : "Cân thực tế (g)"}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={actualWeightG}
                  onChange={(e) => setActualWeightG(e.target.value)}
                  placeholder="2640"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{lang === "en" ? "Parcel size (cm)" : "Kích thước kiện (cm)"}</span>
                <input
                  className={inputClass}
                  value={dimensionsCm}
                  onChange={(e) => setDimensionsCm(e.target.value)}
                  placeholder="52x46x11cm"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-[#5e5750] sm:col-span-2 lg:col-span-4 dark:text-[#a8a097]">
                <span>{t.order.sellerNote}</span>
                <input
                  className={inputClass}
                  value={sellerNote}
                  onChange={(e) => setSellerNote(e.target.value)}
                  placeholder={t.order.sellerNotePlaceholder}
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.order.saveOrder}
              </button>
            </div>
          </form>

          {/* Discounts */}
          <div className="border-t border-[#ece7e1] pt-4 dark:border-[#2b2825]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TicketPercent className="h-4 w-4 text-accent" strokeWidth={1.75} />
                <h4 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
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
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] px-2.5 py-1 text-xs font-medium text-[#4a4540] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {t.order.addDiscount}
                </button>
                <button
                  type="button"
                  onClick={handleSaveDiscounts}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg border border-accent-soft px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent-soft disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {t.order.saveDiscounts}
                </button>
              </div>
            </div>

            {discounts.length === 0 ? (
              <p className="mt-2 text-xs text-[#7c756c] dark:text-[#8f877d]">
                {t.order.noDiscounts}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {discounts.map((d, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <select
                      className="rounded-lg border border-[#dbd4cc] bg-white px-2 py-1.5 text-xs dark:border-[#35312c] dark:bg-[#141311]"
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
                    </select>
                    <input
                      className="w-28 rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-xs tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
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
                      className="min-w-[140px] flex-1 rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-xs dark:border-[#35312c] dark:bg-[#141311]"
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
                      className="rounded-lg p-1.5 text-[#8c847b] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                      aria-label={t.order.deleteOrder}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SKU items + Bulk Matrix */}
          <div className="border-t border-[#ece7e1] pt-4 dark:border-[#2b2825]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-accent" strokeWidth={1.75} />
                <h4 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                  {t.order.itemsTitle(detail.items.length)}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowMatrix((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition hover:bg-accent-soft"
              >
                <Grid3X3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Bulk SKU Matrix (Color × Size)" : "Nhập ma trận Màu × Size"}
              </button>
            </div>

            {showMatrix && (
              <BulkSkuMatrix
                orderId={orderId}
                onClose={() => setShowMatrix(false)}
                onAdded={(updated, count) => {
                  syncForm(updated);
                  setNotice(
                    lang === "en"
                      ? `Added ${count} SKU lines and reallocated unit costs.`
                      : `Đã thêm hàng loạt ${count} dòng SKU và phân bổ lại giá vốn.`
                  );
                  onChanged();
                }}
              />
            )}

            {detail.items.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e7e2dc] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                      <th className="py-2 pr-3 font-medium">{t.order.colProduct}</th>
                      <th className="py-2 pr-3 font-medium">{t.order.colColorSize}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colQty}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colOrigCny}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colDiscCny}</th>
                      <th className="py-2 pr-3 text-right font-medium">
                        {lang === "en" ? "Clothing (₫)" : "Giá áo QĐ (₫)"}
                      </th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colUnitOrig}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colUnitNet}</th>
                      <th className="py-2 pr-2 font-medium">{t.order.colNote}</th>
                      <th className="py-2 w-16" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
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
                          <tr key={it.id} className="bg-[#faf7f4] dark:bg-[#22201d]">
                            <td className="py-1.5 pr-2 font-medium">{it.product_name}</td>
                            <td className="py-1.5 pr-2 text-[#5e5750] dark:text-[#b5aea6]">
                              {[it.color || "—", it.size].join(" / ")}
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                min={1}
                                value={editQty}
                                onChange={(e) => setEditQty(e.target.value)}
                                className="w-14 rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 text-right tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                value={editOrigCny}
                                onChange={(e) => setEditOrigCny(e.target.value)}
                                className="w-16 rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 text-right tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                value={editDiscCny}
                                onChange={(e) => setEditDiscCny(e.target.value)}
                                className="w-16 rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 text-right tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
                              />
                            </td>
                            <td colSpan={3} className="py-1.5 pr-2">
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={editItemStatus}
                                  onChange={(e) => setEditItemStatus(e.target.value)}
                                  className="rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 dark:border-[#35312c] dark:bg-[#141311]"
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
                                  className="min-w-0 flex-1 rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 dark:border-[#35312c] dark:bg-[#141311]"
                                />
                              </div>
                            </td>
                            <td colSpan={2} className="py-1.5 text-right">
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
                                  className="rounded border border-[#dbd4cc] p-1 text-[#6f6861] dark:border-[#35312c]"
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
                        <tr key={it.id}>
                          <td className="py-2 pr-3 font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                            {it.product_name}
                          </td>
                          <td className="py-2 pr-3 text-[#5e5750] dark:text-[#b5aea6]">
                            {[it.color || "—", it.size].join(" / ")}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{it.qty}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {formatCnyFromFen(it.unit_price_cny_fen)}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {formatCnyFromFen(it.unit_discounted_cny_fen)}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                            {formatVnd(clothingNetVnd)}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                            {formatVnd(unitOrig)}
                          </td>
                          <td className="py-2 pr-3 text-right font-semibold text-accent tabular-nums">
                            {formatVnd(unitNet)}
                          </td>
                          <td className="py-2 pr-2 text-[#6f6861] dark:text-[#9c948b]">
                            {it.item_status !== "ok"
                              ? `${itemStatusLabel(it.item_status)}${it.quality_note ? `: ${it.quality_note}` : ""}`
                              : it.quality_note || "—"}
                          </td>
                          <td className="py-2 text-right">
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => startEditItem(it)}
                                disabled={busy}
                                className="rounded p-1 text-[#8c847b] hover:bg-[#f5f2ee] hover:text-[#1f1d1b] dark:hover:bg-[#252320] dark:hover:text-[#f5f2ee]"
                                aria-label="Edit SKU"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(it.id)}
                                disabled={busy}
                                className="rounded p-1 text-[#8c847b] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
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

            <form
              onSubmit={handleAddItem}
              className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg bg-[#f7f4f0] p-3 sm:grid-cols-4 lg:grid-cols-8 dark:bg-[#22201d]"
            >
              <input
                className={`${inputClass} col-span-2`}
                placeholder={t.order.itemNamePlaceholder}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
              />
              <input
                className={inputClass}
                placeholder={t.order.colorPlaceholder}
                value={itemColor}
                onChange={(e) => setItemColor(e.target.value)}
              />
              <input
                className={inputClass}
                placeholder={t.order.sizePlaceholder}
                value={itemSize}
                onChange={(e) => setItemSize(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                type="number"
                min={1}
                placeholder={t.order.colQty}
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.order.colOrigCny}
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.order.colDiscCny}
                value={itemDiscounted}
                onChange={(e) => setItemDiscounted(e.target.value)}
              />
              <select
                className={inputClass}
                value={itemStatus}
                onChange={(e) => setItemStatus(e.target.value)}
              >
                <option value="ok">{t.status.itemOk}</option>
                <option value="defective">{t.status.itemDefective}</option>
                <option value="missing">{t.status.itemMissing}</option>
                <option value="cancelled">{t.status.itemCancelled}</option>
              </select>
              <input
                className={`${inputClass} col-span-2 sm:col-span-3 lg:col-span-6`}
                placeholder={t.order.qualityNotePlaceholder}
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
              />
              <button
                type="submit"
                disabled={busy}
                className="btn-accent col-span-2 inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-50 lg:col-span-2"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                {t.order.addSku}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
