import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Plus,
  Scale,
  Store,
  Trash2,
  Truck,
} from "lucide-react";
import { OrderDetailPanel } from "@/features/purchase-orders/OrderDetailPanel";
import {
  PurchaseOrder,
  allocateTrackingShipping,
  createPurchaseOrder,
  listOrdersByBatch,
} from "@/features/purchase-orders/api";
import { useI18n } from "@/lib/i18n";
import {
  ORDER_STATUS_CLASS,
  extractErrorMessage,
  formatBpsPercent,
  formatCnyFromFen,
  formatKgFromGrams,
  formatShortDate,
  formatVnd,
  formatWaitDuration,
  parseCnyToFen,
  parseVnd,
} from "@/lib/format";
import {
  BatchDetail,
  BatchSummary,
  addTrackingCode,
  createBatch,
  deleteBatch,
  deleteTrackingCode,
  getBatchDetail,
  listBatches,
} from "./api";

export function BatchesView() {
  const { t } = useI18n();
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchDetail, setBatchDetail] = useState<BatchDetail | null>(null);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateBatch, setShowCreateBatch] = useState(false);
  const [bCode, setBCode] = useState("");
  const [bSubBatch, setBSubBatch] = useState("");
  const [bPlatform, setBPlatform] = useState("taobao");
  const [bOrderedAt, setBOrderedAt] = useState("");
  const [bReceivedAt, setBReceivedAt] = useState("");
  const [bDesc, setBDesc] = useState("");

  const [showAddTracking, setShowAddTracking] = useState(false);
  const [tcCode, setTcCode] = useState("");
  const [tcTotalWeightG, setTcTotalWeightG] = useState("");
  const [tcTotalShipCny, setTcTotalShipCny] = useState("");
  const [tcTotalShipVnd, setTcTotalShipVnd] = useState("");
  const [tcFirstKg, setTcFirstKg] = useState("");
  const [tcExtraKg, setTcExtraKg] = useState("");
  const [tcTax, setTcTax] = useState("");

  const [showAddOrder, setShowAddOrder] = useState(false);
  const [oShopName, setOShopName] = useState("");
  const [oOrderCode, setOOrderCode] = useState("");
  const [oTrackingId, setOTrackingId] = useState("");
  const [oPaidVnd, setOPaidVnd] = useState("");
  const [oFeeVnd, setOFeeVnd] = useState("");
  const [oWeightG, setOWeightG] = useState("");

  const platformLabel = (p: string) =>
    p === "taobao" ? "Taobao" : p === "1688" ? "1688" : t.status.platformOther;

  const orderStatusLabel = (s: string) => {
    switch (s) {
      case "ordered":
        return t.status.ordered;
      case "in_transit":
        return t.status.in_transit;
      case "received":
        return t.status.received;
      case "cancelled":
        return t.status.cancelled;
      default:
        return s;
    }
  };

  async function refreshBatches() {
    setLoading(true);
    setError(null);
    try {
      setBatches(await listBatches());
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function refreshSelectedBatch(batchId: number) {
    setError(null);
    try {
      const [detail, batchOrders] = await Promise.all([
        getBatchDetail(batchId),
        listOrdersByBatch(batchId),
      ]);
      setBatchDetail(detail);
      setOrders(batchOrders);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  useEffect(() => {
    void refreshBatches();
  }, []);

  useEffect(() => {
    if (selectedBatchId != null) {
      void refreshSelectedBatch(selectedBatchId);
    }
  }, [selectedBatchId]);

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!bCode.trim()) {
      setError(t.batches.batchCodeErr);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createBatch({
        batch_code: bCode.trim(),
        sub_batch: bSubBatch.trim() || null,
        platform: bPlatform,
        ordered_at: bOrderedAt || null,
        received_at: bReceivedAt || null,
        description: bDesc.trim() || null,
      });
      setBCode("");
      setBSubBatch("");
      setBOrderedAt("");
      setBReceivedAt("");
      setBDesc("");
      setShowCreateBatch(false);
      await refreshBatches();
      setSelectedBatchId(created.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBatch(batchId: number) {
    setBusy(true);
    setError(null);
    try {
      await deleteBatch(batchId);
      setSelectedBatchId(null);
      setBatchDetail(null);
      setOrders([]);
      setSelectedOrderId(null);
      await refreshBatches();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTracking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBatchId || !tcCode.trim()) {
      setError(t.batches.trackingReq);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await addTrackingCode({
        batch_id: selectedBatchId,
        tracking_code: tcCode.trim(),
        total_weight_g: tcTotalWeightG.trim()
          ? Number.parseInt(tcTotalWeightG, 10) || null
          : null,
        total_shipping_cny_fen: tcTotalShipCny.trim()
          ? parseCnyToFen(tcTotalShipCny)
          : null,
        total_shipping_vnd: tcTotalShipVnd.trim() ? parseVnd(tcTotalShipVnd) : null,
        first_kg_fee_cny_fen: tcFirstKg.trim() ? parseCnyToFen(tcFirstKg) : null,
        extra_kg_fee_cny_fen: tcExtraKg.trim() ? parseCnyToFen(tcExtraKg) : null,
        other_tax_cny_fen: tcTax.trim() ? parseCnyToFen(tcTax) : null,
      });
      setTcCode("");
      setTcTotalWeightG("");
      setTcTotalShipCny("");
      setTcTotalShipVnd("");
      setTcFirstKg("");
      setTcExtraKg("");
      setTcTax("");
      setShowAddTracking(false);
      await refreshSelectedBatch(selectedBatchId);
      setNotice(t.batches.trackingAdded);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTracking(id: number) {
    if (!selectedBatchId) return;
    setBusy(true);
    setError(null);
    try {
      await deleteTrackingCode(id);
      await refreshSelectedBatch(selectedBatchId);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAllocateShipping(trackingId: number) {
    if (!selectedBatchId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await allocateTrackingShipping(trackingId);
      await refreshSelectedBatch(selectedBatchId);
      await refreshBatches();
      setNotice(t.batches.allocatedNotice(result.length));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBatchId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const detail = await createPurchaseOrder({
        batch_id: selectedBatchId,
        tracking_code_id: oTrackingId ? Number(oTrackingId) : null,
        shop_name: oShopName.trim() || null,
        shop_order_code: oOrderCode.trim() || null,
        status: "ordered",
        paid_vnd: parseVnd(oPaidVnd),
        payment_fee_vnd: parseVnd(oFeeVnd),
        weight_g: oWeightG.trim() ? Number.parseInt(oWeightG, 10) || null : null,
      });
      setOShopName("");
      setOOrderCode("");
      setOTrackingId("");
      setOPaidVnd("");
      setOFeeVnd("");
      setOWeightG("");
      setShowAddOrder(false);
      await refreshSelectedBatch(selectedBatchId);
      await refreshBatches();
      setSelectedOrderId(detail.order.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-sm text-[#1f1d1b] focus:border-[#9f3b49] focus:outline-none focus:ring-2 focus:ring-[#9f3b49]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee] dark:focus:border-[#e68a98]";

  if (selectedBatchId != null && batchDetail) {
    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const sumPaidVnd = activeOrders.reduce((s, o) => s + o.paid_vnd, 0);
    const sumTransitVnd = activeOrders.reduce((s, o) => s + o.transit_shipping_vnd, 0);
    const trackingMap = new Map(
      batchDetail.tracking_codes.map((tc) => [tc.id, tc.tracking_code])
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => {
                setSelectedBatchId(null);
                setSelectedOrderId(null);
                setNotice(null);
                setError(null);
                void refreshBatches();
              }}
              className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-[#6f6861] transition hover:text-[#1f1d1b] dark:text-[#9c948b] dark:hover:text-[#f5f2ee]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.backToList}
            </button>
            <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
              {batchDetail.batch.batch_code}
              {batchDetail.batch.sub_batch ? ` (${batchDetail.batch.sub_batch})` : ""}
              <span className="ml-2.5 text-sm font-normal text-[#6f6861] dark:text-[#9c948b]">
                {platformLabel(batchDetail.batch.platform)}
              </span>
            </h2>
            <p className="mt-1 text-sm text-[#6f6861] dark:text-[#9c948b]">
              {batchDetail.batch.description || t.batches.noDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleDeleteBatch(batchDetail.batch.id)}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/70 dark:text-red-300 dark:hover:bg-red-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t.batches.deleteBatch}
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#e7e2dc] bg-white p-4 text-sm sm:grid-cols-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <div>
            <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
              {t.batches.dateOrderReceive}
            </dt>
            <dd className="mt-1 font-medium tabular-nums">
              {formatShortDate(batchDetail.batch.ordered_at)} →{" "}
              {formatShortDate(batchDetail.batch.received_at)}
            </dd>
          </div>
          <div>
            <dt className="inline-flex items-center gap-1 text-xs text-[#6f6861] dark:text-[#9c948b]">
              <Clock className="h-3 w-3" strokeWidth={1.75} />
              {t.batches.waitDuration}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {formatWaitDuration(
                batchDetail.batch.ordered_at,
                batchDetail.batch.received_at
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
              {t.batches.totalGoodsExCancel}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">{formatVnd(sumPaidVnd)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
              {t.batches.totalTransitLong}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">{formatVnd(sumTransitVnd)}</dd>
          </div>
        </dl>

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

        <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
              <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.batches.trackingTitle(batchDetail.tracking_codes.length)}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowAddTracking((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] px-2.5 py-1 text-xs font-medium text-[#4a4540] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.addTracking}
            </button>
          </div>

          {showAddTracking && (
            <form
              onSubmit={handleAddTracking}
              className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg bg-[#f7f4f0] p-3 sm:grid-cols-4 dark:bg-[#22201d]"
            >
              <input
                className={`${inputClass} col-span-2 font-mono`}
                placeholder={t.batches.trackingPlaceholder}
                value={tcCode}
                onChange={(e) => setTcCode(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.totalWeightG}
                value={tcTotalWeightG}
                onChange={(e) => setTcTotalWeightG(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.totalShipVnd}
                value={tcTotalShipVnd}
                onChange={(e) => setTcTotalShipVnd(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.totalShipCny}
                value={tcTotalShipCny}
                onChange={(e) => setTcTotalShipCny(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.firstKg}
                value={tcFirstKg}
                onChange={(e) => setTcFirstKg(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.extraKg}
                value={tcExtraKg}
                onChange={(e) => setTcExtraKg(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.otherTax}
                value={tcTax}
                onChange={(e) => setTcTax(e.target.value)}
              />
              <div className="col-span-2 flex justify-end gap-2 sm:col-span-4">
                <button
                  type="button"
                  onClick={() => setShowAddTracking(false)}
                  className="rounded-lg border border-[#dbd4cc] px-3 py-1.5 text-xs font-medium dark:border-[#35312c]"
                >
                  {t.batches.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#9f3b49] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#87303d] disabled:opacity-50"
                >
                  {t.batches.saveTracking}
                </button>
              </div>
            </form>
          )}

          {batchDetail.tracking_codes.length > 0 && (
            <ul className="mt-3 divide-y divide-[#f0ebe5] dark:divide-[#262320]">
              {batchDetail.tracking_codes.map((tc) => (
                <li
                  key={tc.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-mono font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                      {tc.tracking_code}
                    </p>
                    <p className="text-[#6f6861] tabular-nums dark:text-[#9c948b]">
                      {t.batches.weightLabel}: {formatKgFromGrams(tc.total_weight_g)} ·{" "}
                      {t.batches.shipLabel}: {formatCnyFromFen(tc.total_shipping_cny_fen)} /{" "}
                      {formatVnd(tc.total_shipping_vnd)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAllocateShipping(tc.id)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#9f3b49]/40 px-2.5 py-1 text-xs font-medium text-[#9f3b49] hover:bg-[#9f3b49]/5 disabled:opacity-50 dark:border-[#e68a98]/50 dark:text-[#e68a98]"
                    >
                      <Scale className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t.batches.allocateByWeight}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTracking(tc.id)}
                      disabled={busy}
                      className="rounded p-1 text-[#8c847b] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                      aria-label={t.batches.deleteBatch}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
              <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.batches.ordersTitle(orders.length)}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowAddOrder((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9f3b49] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#87303d]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.addOrder}
            </button>
          </div>

          {showAddOrder && (
            <form
              onSubmit={handleCreateOrder}
              className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg bg-[#f7f4f0] p-3 sm:grid-cols-3 lg:grid-cols-6 dark:bg-[#22201d]"
            >
              <input
                className={inputClass}
                placeholder={t.batches.shopName}
                value={oShopName}
                onChange={(e) => setOShopName(e.target.value)}
              />
              <input
                className={`${inputClass} font-mono`}
                placeholder={t.batches.shopOrderCode}
                value={oOrderCode}
                onChange={(e) => setOOrderCode(e.target.value)}
              />
              <select
                className={inputClass}
                value={oTrackingId}
                onChange={(e) => setOTrackingId(e.target.value)}
              >
                <option value="">{t.batches.trackingOptional}</option>
                {batchDetail.tracking_codes.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.tracking_code}
                  </option>
                ))}
              </select>
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.paidVndShort}
                value={oPaidVnd}
                onChange={(e) => setOPaidVnd(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.feeVndShort}
                value={oFeeVnd}
                onChange={(e) => setOFeeVnd(e.target.value)}
              />
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.weightGShort}
                value={oWeightG}
                onChange={(e) => setOWeightG(e.target.value)}
              />
              <div className="col-span-2 flex justify-end gap-2 sm:col-span-3 lg:col-span-6">
                <button
                  type="button"
                  onClick={() => setShowAddOrder(false)}
                  className="rounded-lg border border-[#dbd4cc] px-3 py-1.5 text-xs font-medium dark:border-[#35312c]"
                >
                  {t.batches.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#9f3b49] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#87303d] disabled:opacity-50"
                >
                  {t.batches.createOrder}
                </button>
              </div>
            </form>
          )}

          {orders.length === 0 ? (
            <p className="mt-4 text-sm text-[#6f6861] dark:text-[#9c948b]">
              {t.batches.noOrders}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e7e2dc] text-xs text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                    <th className="py-2 pr-3 font-medium">{t.batches.colShopOrder}</th>
                    <th className="py-2 pr-3 font-medium">{t.batches.colStatus}</th>
                    <th className="py-2 pr-3 font-medium">{t.batches.colTracking}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t.batches.colWeight}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t.batches.colPaid}</th>
                    <th className="py-2 text-right font-medium">{t.batches.colTransit}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                  {orders.map((o) => {
                    const active = selectedOrderId === o.id;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => setSelectedOrderId(o.id)}
                        className={`cursor-pointer transition ${
                          active
                            ? "bg-[#9f3b49]/6 dark:bg-[#e68a98]/10"
                            : "hover:bg-[#faf7f4] dark:hover:bg-[#22201d]"
                        } ${o.status === "cancelled" ? "opacity-60" : ""}`}
                      >
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                            {o.shop_name || t.batches.unnamedShop}
                          </p>
                          {o.shop_order_code && (
                            <p className="font-mono text-xs text-[#756d65] dark:text-[#9c948b]">
                              {o.shop_order_code}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${ORDER_STATUS_CLASS[o.status] ?? ""}`}
                          >
                            {orderStatusLabel(o.status)}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs text-[#5e5750] dark:text-[#a8a097]">
                          {o.tracking_code_id
                            ? trackingMap.get(o.tracking_code_id) ?? "—"
                            : "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-xs tabular-nums text-[#5e5750] dark:text-[#a8a097]">
                          {formatKgFromGrams(o.weight_g)}
                          {o.weight_share_bps != null
                            ? ` (${formatBpsPercent(o.weight_share_bps)})`
                            : ""}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-medium tabular-nums">
                          {formatVnd(o.paid_vnd)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-[#5e5750] dark:text-[#b5aea6]">
                          {formatVnd(o.transit_shipping_vnd)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedOrderId != null && (
          <OrderDetailPanel
            orderId={selectedOrderId}
            trackingCodes={batchDetail.tracking_codes}
            onClose={() => setSelectedOrderId(null)}
            onChanged={() => {
              void refreshSelectedBatch(selectedBatchId);
              void refreshBatches();
            }}
          />
        )}
      </div>
    );
  }

  const filtered =
    platformFilter === "all"
      ? batches
      : batches.filter((b) => b.platform === platformFilter);
  const totalOrders = filtered.reduce((s, b) => s + b.order_count, 0);
  const totalPaid = filtered.reduce((s, b) => s + b.total_paid_vnd, 0);
  const totalTransit = filtered.reduce((s, b) => s + b.total_transit_shipping_vnd, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
            {t.batches.title}
          </h2>
          <p className="mt-1 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {t.batches.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateBatch((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#9f3b49] px-3.5 py-2 text-sm font-medium text-white transition hover:bg-[#87303d]"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          {t.batches.createBatch}
        </button>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.batches.visibleCount}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{filtered.length}</dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.batches.totalOrders}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{totalOrders}</dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.batches.totalGoods}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{formatVnd(totalPaid)}</dd>
        </div>
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">{t.batches.totalTransit}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{formatVnd(totalTransit)}</dd>
        </div>
      </dl>

      {showCreateBatch && (
        <form
          onSubmit={handleCreateBatch}
          className="grid grid-cols-1 gap-3 rounded-xl border border-[#e7e2dc] bg-white p-5 sm:grid-cols-2 lg:grid-cols-3 dark:border-[#2b2825] dark:bg-[#1a1917]"
        >
          <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
            <span>{t.batches.batchCodeReq}</span>
            <input
              className={inputClass}
              placeholder="DOT-7"
              value={bCode}
              onChange={(e) => setBCode(e.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
            <span>{t.batches.subBatch}</span>
            <input
              className={inputClass}
              placeholder="7-1"
              value={bSubBatch}
              onChange={(e) => setBSubBatch(e.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
            <span>{t.batches.platform}</span>
            <select
              className={inputClass}
              value={bPlatform}
              onChange={(e) => setBPlatform(e.target.value)}
            >
              <option value="taobao">Taobao</option>
              <option value="1688">1688</option>
              <option value="other">{t.status.platformOther}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
            <span>{t.batches.orderedAt}</span>
            <input
              type="datetime-local"
              className={inputClass}
              value={bOrderedAt}
              onChange={(e) => setBOrderedAt(e.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
            <span>{t.batches.receivedAt}</span>
            <input
              type="datetime-local"
              className={inputClass}
              value={bReceivedAt}
              onChange={(e) => setBReceivedAt(e.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#5e5750] dark:text-[#a8a097]">
            <span>{t.batches.description}</span>
            <input
              className={inputClass}
              placeholder={t.batches.descPlaceholder}
              value={bDesc}
              onChange={(e) => setBDesc(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
            <button
              type="button"
              onClick={() => setShowCreateBatch(false)}
              className="rounded-lg border border-[#dbd4cc] px-3 py-1.5 text-sm font-medium dark:border-[#35312c]"
            >
              {t.batches.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#9f3b49] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#87303d] disabled:opacity-50"
            >
              {t.batches.saveBatch}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      <div className="flex items-center gap-1.5">
        {[
          { id: "all", label: t.batches.filterAll },
          { id: "taobao", label: "Taobao" },
          { id: "1688", label: "1688" },
          { id: "other", label: t.status.platformOther },
        ].map((f) => {
          const active = platformFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setPlatformFilter(f.id)}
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

      {loading ? (
        <p className="py-8 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.batches.loadingList}
        </p>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-10 text-center dark:border-[#2b2825] dark:bg-[#1a1917]">
          <p className="text-sm font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
            {t.batches.emptyTitle}
          </p>
          <p className="mt-1 text-xs text-[#6f6861] dark:text-[#9c948b]">
            {t.batches.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#e7e2dc] bg-white dark:border-[#2b2825] dark:bg-[#1a1917]">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#e7e2dc] text-xs text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                <th className="px-4 py-3 font-medium">{t.batches.colBatch}</th>
                <th className="px-4 py-3 font-medium">{t.batches.colPlatform}</th>
                <th className="px-4 py-3 font-medium">{t.batches.colWait}</th>
                <th className="px-4 py-3 text-right font-medium">{t.batches.colOrders}</th>
                <th className="px-4 py-3 text-right font-medium">{t.batches.colGoods}</th>
                <th className="px-4 py-3 text-right font-medium">{t.batches.colTransit}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
              {filtered.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => setSelectedBatchId(b.id)}
                  className="cursor-pointer transition hover:bg-[#faf7f4] dark:hover:bg-[#22201d]"
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                      {b.batch_code}
                      {b.sub_batch ? (
                        <span className="ml-1.5 text-xs font-normal text-[#6f6861] dark:text-[#9c948b]">
                          ({b.sub_batch})
                        </span>
                      ) : null}
                    </p>
                    {b.description && (
                      <p className="mt-0.5 text-xs text-[#6f6861] dark:text-[#9c948b]">
                        {b.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#4a4540] dark:text-[#b5aea6]">
                    {platformLabel(b.platform)}
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-[#5e5750] dark:text-[#a8a097]">
                    {formatWaitDuration(b.ordered_at, b.received_at)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{b.order_count}</td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">
                    {formatVnd(b.total_paid_vnd)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#5e5750] dark:text-[#b5aea6]">
                    {formatVnd(b.total_transit_shipping_vnd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
