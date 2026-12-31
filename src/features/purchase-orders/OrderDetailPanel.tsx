import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Save,
  Tag,
  TicketPercent,
  Trash2,
  X,
} from "lucide-react";
import { TrackingCode } from "@/features/batches/api";
import { useI18n } from "@/lib/i18n";
import {
  extractErrorMessage,
  fenToInput,
  formatBpsPercent,
  formatCnyFromFen,
  formatVnd,
  parseCnyToFen,
  parseVnd,
} from "@/lib/format";
import {
  PurchaseOrderDetail,
  addOrderItem,
  deleteOrderItem,
  deletePurchaseOrder,
  getOrderDetail,
  replaceOrderDiscounts,
  updatePurchaseOrder,
} from "./api";

interface OrderDetailPanelProps {
  orderId: number;
  trackingCodes: TrackingCode[];
  onClose: () => void;
  onChanged: () => void;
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
}: OrderDetailPanelProps) {
  const { t } = useI18n();
  const [detail, setDetail] = useState<PurchaseOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
  const [sellerNote, setSellerNote] = useState("");

  const [discounts, setDiscounts] = useState<DiscountDraft[]>([]);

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
    "w-full rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-sm text-[#1f1d1b] focus:border-[#9f3b49] focus:outline-none focus:ring-2 focus:ring-[#9f3b49]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee] dark:focus:border-[#e68a98]";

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
        <div className="flex items-center gap-2">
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

          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-[#f7f4f0] p-3.5 text-sm sm:grid-cols-4 dark:bg-[#22201d]">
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
                {t.order.rateBase}
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {detail.pricing.exchange_rate_base_vnd > 0
                  ? formatVnd(detail.pricing.exchange_rate_base_vnd)
                  : "—"}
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
              <dd className="mt-0.5 font-semibold text-[#9f3b49] tabular-nums dark:text-[#e68a98]">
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
              <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
                <span>{t.order.paymentFeeVnd}</span>
                <input
                  className={`${inputClass} tabular-nums`}
                  value={paymentFeeVnd}
                  onChange={(e) => setPaymentFeeVnd(e.target.value)}
                  placeholder="13567"
                />
              </label>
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
                <span>{t.order.weightG}</span>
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
              <label className="space-y-1 text-xs font-medium text-[#5e5750] sm:col-span-2 dark:text-[#a8a097]">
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9f3b49] px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-[#87303d] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.order.saveOrder}
              </button>
            </div>
          </form>

          <div className="border-t border-[#ece7e1] pt-4 dark:border-[#2b2825]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TicketPercent className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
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
                  className="inline-flex items-center gap-1 rounded-lg border border-[#9f3b49] px-2.5 py-1 text-xs font-medium text-[#9f3b49] hover:bg-[#9f3b49]/5 disabled:opacity-50 dark:border-[#e68a98] dark:text-[#e68a98]"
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

          <div className="border-t border-[#ece7e1] pt-4 dark:border-[#2b2825]">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
              <h4 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.order.itemsTitle(detail.items.length)}
              </h4>
            </div>

            {detail.items.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e7e2dc] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                      <th className="py-2 pr-3 font-medium">{t.order.colProduct}</th>
                      <th className="py-2 pr-3 font-medium">{t.order.colColorSize}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colQty}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colOrigCny}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colDiscCny}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colUnitOrig}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t.order.colUnitNet}</th>
                      <th className="py-2 pr-2 font-medium">{t.order.colNote}</th>
                      <th className="py-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                    {detail.items.map((it) => {
                      const unitOrig =
                        it.allocated_cost_vnd_original != null
                          ? Math.round(it.allocated_cost_vnd_original / Math.max(1, it.qty))
                          : null;
                      const unitNet =
                        it.allocated_cost_vnd_net != null
                          ? Math.round(it.allocated_cost_vnd_net / Math.max(1, it.qty))
                          : null;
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
                            {formatVnd(unitOrig)}
                          </td>
                          <td className="py-2 pr-3 text-right font-semibold tabular-nums text-[#9f3b49] dark:text-[#e68a98]">
                            {formatVnd(unitNet)}
                          </td>
                          <td className="py-2 pr-2 text-[#6f6861] dark:text-[#9c948b]">
                            {it.item_status !== "ok"
                              ? `${itemStatusLabel(it.item_status)}${it.quality_note ? `: ${it.quality_note}` : ""}`
                              : it.quality_note || "—"}
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(it.id)}
                              disabled={busy}
                              className="rounded p-1 text-[#8c847b] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                              aria-label={t.order.deleteOrder}
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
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
                className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#9f3b49] px-3 py-1.5 text-sm font-medium text-white transition hover:bg-[#87303d] disabled:opacity-50 lg:col-span-2"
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
