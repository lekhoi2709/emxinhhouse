import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Clock,
  Copy,
  Layers,
  List,
  Pencil,
  Plus,
  Scale,
  Store,
  TableProperties,
  Trash2,
  Truck,
} from "lucide-react";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { Select } from "@/components/ui/Select";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
} from "@/components/ui/TableControls";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import { OrderDetailPanel } from "@/features/purchase-orders/OrderDetailPanel";
import {
  PurchaseOrder,
  allocateTrackingShipping,
  createPurchaseOrder,
  duplicatePurchaseOrder,
  listOrdersByBatch,
} from "@/features/purchase-orders/api";
import { useI18n } from "@/lib/i18n";
import { estimateFxFeeVnd, usePreferences } from "@/lib/preferences";
import {
  ORDER_STATUS_CLASS,
  extractErrorMessage,
  fenToInput,
  formatBpsPercent,
  formatCnyFromFen,
  formatKgFromGrams,
  formatShortDate,
  formatVnd,
  formatWaitDuration,
  parseCnyToFen,
  parseVnd,
} from "@/lib/format";
import { BulkOrdersGrid } from "./BulkOrdersGrid";
import {
  BatchDetail,
  BatchOverviewRow,
  BatchSummary,
  TrackingCode,
  addTrackingCode,
  createBatch,
  deleteBatch,
  deleteTrackingCode,
  getBatchDetail,
  listBatchOverview,
  listBatches,
  updateBatch,
  updateTrackingCode,
} from "./api";

export function BatchesView() {
  const { t, lang } = useI18n();
  const { prefs } = usePreferences();

  const [viewMode, setViewMode] = useState<"batches" | "overview">("batches");
  const [dragCol, setDragCol] = useState<string | null>(null);

  const listColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "batch", label: t.batches.colBatch, defaultWidth: 340, minWidth: 180, locked: true },
      { key: "platform", label: t.batches.colPlatform, defaultWidth: 110, minWidth: 80 },
      { key: "wait", label: t.batches.colWait, defaultWidth: 135, minWidth: 100 },
      { key: "orders", label: t.batches.colOrders, defaultWidth: 96, minWidth: 76, align: "right" },
      { key: "goods", label: t.batches.colGoods, defaultWidth: 155, minWidth: 115, align: "right" },
      { key: "transit", label: t.batches.colTransit, defaultWidth: 145, minWidth: 110, align: "right" },
    ],
    [t]
  );

  const overviewColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "batch", label: t.batches.colBatch, defaultWidth: 190, minWidth: 120, locked: true },
      { key: "tracking", label: lang === "en" ? "Tracking" : "Mã TC", defaultWidth: 140, minWidth: 95 },
      { key: "dates", label: lang === "en" ? "Ordered / Received" : "Đặt / Nhận", defaultWidth: 125, minWidth: 95 },
      { key: "wait", label: t.batches.colWait, defaultWidth: 125, minWidth: 95 },
      { key: "platform", label: t.batches.colPlatform, defaultWidth: 96, minWidth: 76 },
      { key: "shops", label: lang === "en" ? "Shops / Qty" : "Shop / SL", defaultWidth: 100, minWidth: 80, align: "right" },
      { key: "paid", label: lang === "en" ? "Paid (₫)" : "Tiền TT", defaultWidth: 135, minWidth: 105, align: "right" },
      { key: "netOrder", label: lang === "en" ? "Net (¥ / ₫)" : "Đơn (¥ / ₫)", defaultWidth: 135, minWidth: 105, align: "right" },
      { key: "rates", label: lang === "en" ? "FX rate" : "Tỷ giá", defaultWidth: 115, minWidth: 90, align: "right" },
      { key: "clothing", label: lang === "en" ? "Clothing" : "Giá áo", defaultWidth: 130, minWidth: 100, align: "right" },
      { key: "discounts", label: lang === "en" ? "Discounts" : "Giảm giá", defaultWidth: 110, minWidth: 85, align: "right" },
      { key: "shipping", label: lang === "en" ? "Ship / FX fee" : "Ship / Phí CĐ", defaultWidth: 155, minWidth: 115, align: "right" },
    ],
    [t, lang]
  );

  const listLayout = useTableLayout("batches_list", listColumnSpecs);
  const overviewLayout = useTableLayout("batches_overview", overviewColumnSpecs);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [overviewRows, setOverviewRows] = useState<BatchOverviewRow[]>([]);
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchDetail, setBatchDetail] = useState<BatchDetail | null>(null);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create/Edit batch form
  const [showCreateBatch, setShowCreateBatch] = useState(false);
  const [editingBatch, setEditingBatch] = useState(false);
  const [bCode, setBCode] = useState("");
  const [bSubBatch, setBSubBatch] = useState("");
  const [bPlatform, setBPlatform] = useState("taobao");
  const [bOrderedAt, setBOrderedAt] = useState("");
  const [bReceivedAt, setBReceivedAt] = useState("");
  const [bDesc, setBDesc] = useState("");

  // Add/Edit tracking code form (with sub_batch, ordered_at, received_at, description)
  const [showAddTracking, setShowAddTracking] = useState(false);
  const [editingTrackingId, setEditingTrackingId] = useState<number | null>(null);
  const [tcCode, setTcCode] = useState("");
  const [tcSubBatch, setTcSubBatch] = useState("");
  const [tcOrderedAt, setTcOrderedAt] = useState("");
  const [tcReceivedAt, setTcReceivedAt] = useState("");
  const [tcDesc, setTcDesc] = useState("");
  const [tcTotalWeightG, setTcTotalWeightG] = useState("");
  const [tcTotalShipCny, setTcTotalShipCny] = useState("");
  const [tcTotalShipVnd, setTcTotalShipVnd] = useState("");
  const [tcFirstKg, setTcFirstKg] = useState("");
  const [tcExtraKg, setTcExtraKg] = useState("");
  const [tcTax, setTcTax] = useState("");

  // Single vs Bulk add order
  const [showAddOrder, setShowAddOrder] = useState(false);
  const [showBulkOrders, setShowBulkOrders] = useState(false);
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
      const [list, ov] = await Promise.all([listBatches(), listBatchOverview()]);
      setBatches(list);
      setOverviewRows(ov);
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

  // Listen to global `N` shortcut
  useEffect(() => {
    function onNew() {
      if (selectedBatchId != null) {
        setShowBulkOrders(false);
        setShowAddOrder(true);
      } else {
        setShowCreateBatch(true);
      }
    }
    window.addEventListener("emxinh:new", onNew);
    return () => window.removeEventListener("emxinh:new", onNew);
  }, [selectedBatchId]);

  function openEditBatchForm() {
    if (!batchDetail) return;
    const b = batchDetail.batch;
    setBCode(b.batch_code);
    setBSubBatch(b.sub_batch ?? "");
    setBPlatform(b.platform);
    setBOrderedAt(b.ordered_at ?? "");
    setBReceivedAt(b.received_at ?? "");
    setBDesc(b.description ?? "");
    setEditingBatch(true);
  }

  async function handleSaveEditBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBatchId || !bCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await updateBatch(selectedBatchId, {
        batch_code: bCode.trim(),
        sub_batch: bSubBatch.trim() || null,
        platform: bPlatform,
        ordered_at: bOrderedAt || null,
        received_at: bReceivedAt || null,
        description: bDesc.trim() || null,
      });
      setEditingBatch(false);
      await refreshSelectedBatch(selectedBatchId);
      await refreshBatches();
      setNotice(lang === "en" ? "Batch updated." : "Đã cập nhật thông tin đợt hàng.");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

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

  function resetTrackingForm() {
    setEditingTrackingId(null);
    setTcCode("");
    setTcSubBatch("");
    setTcOrderedAt("");
    setTcReceivedAt("");
    setTcDesc("");
    setTcTotalWeightG("");
    setTcTotalShipCny("");
    setTcTotalShipVnd("");
    setTcFirstKg("");
    setTcExtraKg("");
    setTcTax("");
    setShowAddTracking(false);
  }

  function startEditTracking(tc: TrackingCode) {
    setEditingTrackingId(tc.id);
    setTcCode(tc.tracking_code);
    setTcSubBatch(tc.sub_batch ?? "");
    setTcOrderedAt(tc.ordered_at ?? "");
    setTcReceivedAt(tc.received_at ?? "");
    setTcDesc(tc.description ?? "");
    setTcTotalWeightG(tc.total_weight_g ? String(tc.total_weight_g) : "");
    setTcTotalShipCny(fenToInput(tc.total_shipping_cny_fen));
    setTcTotalShipVnd(tc.total_shipping_vnd ? String(tc.total_shipping_vnd) : "");
    setTcFirstKg(fenToInput(tc.first_kg_fee_cny_fen));
    setTcExtraKg(fenToInput(tc.extra_kg_fee_cny_fen));
    setTcTax(fenToInput(tc.other_tax_cny_fen));
    setShowAddTracking(true);
  }

  function calc1688ShippingCny() {
    const sumFen = parseCnyToFen(tcFirstKg) + parseCnyToFen(tcExtraKg) + parseCnyToFen(tcTax);
    if (sumFen > 0) setTcTotalShipCny(fenToInput(sumFen));
  }

  async function handleSaveTracking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBatchId || !tcCode.trim()) {
      setError(t.batches.trackingReq);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const payload = {
      batch_id: selectedBatchId,
      tracking_code: tcCode.trim(),
      sub_batch: tcSubBatch.trim() || null,
      ordered_at: tcOrderedAt || null,
      received_at: tcReceivedAt || null,
      description: tcDesc.trim() || null,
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
    };
    try {
      if (editingTrackingId != null) {
        await updateTrackingCode(editingTrackingId, payload);
        setNotice(lang === "en" ? "Tracking parcel updated." : "Đã cập nhật kiện trung chuyển.");
      } else {
        await addTrackingCode(payload);
        setNotice(t.batches.trackingAdded);
      }
      resetTrackingForm();
      await refreshSelectedBatch(selectedBatchId);
      await refreshBatches();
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
      await refreshBatches();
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

  async function handleDuplicateOrder(e: React.MouseEvent, orderId: number) {
    e.stopPropagation();
    if (!selectedBatchId) return;
    setBusy(true);
    setError(null);
    try {
      const cloned = await duplicatePurchaseOrder(orderId);
      await refreshSelectedBatch(selectedBatchId);
      await refreshBatches();
      setSelectedOrderId(cloned.order.id);
      setNotice(lang === "en" ? "Duplicated shop order." : "Đã nhân bản đơn shop.");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15";

  // --- Batch detail drill-down ---
  if (selectedBatchId != null && batchDetail) {
    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const sumPaidVnd = activeOrders.reduce((s, o) => s + o.paid_vnd, 0);
    const sumTransitVnd = activeOrders.reduce((s, o) => s + o.transit_shipping_vnd, 0);
    const trackingMap = new Map(
      batchDetail.tracking_codes.map((tc) => [
        tc.id,
        tc.sub_batch ? `${tc.sub_batch} · ${tc.tracking_code}` : tc.tracking_code,
      ])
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
                setEditingBatch(false);
                setNotice(null);
                setError(null);
                void refreshBatches();
              }}
              className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted transition hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.backToList}
            </button>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {batchDetail.batch.batch_code}
              {batchDetail.batch.sub_batch ? ` (${batchDetail.batch.sub_batch})` : ""}
              <span className="ml-2.5 text-sm font-normal text-muted">
                {platformLabel(batchDetail.batch.platform)}
              </span>
            </h2>
            <p className="mt-1 text-sm text-muted">
              {batchDetail.batch.description || t.batches.noDesc}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (editingBatch ? setEditingBatch(false) : openEditBatchForm())}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              {lang === "en" ? "Edit batch" : "Sửa đợt"}
            </button>
            <button
              type="button"
              onClick={() => handleDeleteBatch(batchDetail.batch.id)}
              disabled={busy}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.deleteBatch}
            </button>
          </div>
        </div>

        {editingBatch && (
          <form
            onSubmit={handleSaveEditBatch}
            className="grid grid-cols-1 gap-3 rounded-xl border border-accent-soft bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className="space-y-1 text-xs font-medium text-subtle">
              <span>{t.batches.batchCodeReq}</span>
              <input className={inputClass} value={bCode} onChange={(e) => setBCode(e.target.value)} />
            </label>
            <label className="space-y-1 text-xs font-medium text-subtle">
              <span>{t.batches.subBatch}</span>
              <input className={inputClass} value={bSubBatch} onChange={(e) => setBSubBatch(e.target.value)} />
            </label>
            <div className="space-y-1 text-xs font-medium text-muted">
              <span>{t.batches.platform}</span>
              <Select value={bPlatform} onChange={(e) => setBPlatform(e.target.value)}>
                <option value="taobao">Taobao</option>
                <option value="1688">1688</option>
                <option value="other">{t.status.platformOther}</option>
              </Select>
            </div>
            <div className="space-y-1 text-xs font-medium text-muted">
              <span>{t.batches.orderedAt}</span>
              <DateTimePicker value={bOrderedAt} onChange={setBOrderedAt} />
            </div>
            <div className="space-y-1 text-xs font-medium text-muted">
              <span>{t.batches.receivedAt}</span>
              <DateTimePicker value={bReceivedAt} onChange={setBReceivedAt} />
            </div>
            <label className="space-y-1 text-xs font-medium text-subtle">
              <span>{t.batches.description}</span>
              <input className={inputClass} value={bDesc} onChange={(e) => setBDesc(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <button type="button" onClick={() => setEditingBatch(false)} className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground">
                {t.batches.cancel}
              </button>
              <button type="submit" disabled={busy} className="btn-accent inline-flex h-8 items-center rounded-md px-3.5 text-xs font-medium disabled:opacity-50">
                {t.batches.saveBatch}
              </button>
            </div>
          </form>
        )}

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface p-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">{t.batches.dateOrderReceive}</dt>
            <dd className="mt-1 whitespace-nowrap font-medium tabular-nums">
              {formatShortDate(batchDetail.batch.ordered_at)} → {formatShortDate(batchDetail.batch.received_at)}
            </dd>
          </div>
          <div>
            <dt className="inline-flex items-center gap-1 text-xs text-muted">
              <Clock className="h-3 w-3" strokeWidth={1.75} />
              {t.batches.waitDuration}
            </dt>
            <dd className="mt-1 whitespace-nowrap font-semibold tabular-nums">
              {formatWaitDuration(batchDetail.batch.ordered_at, batchDetail.batch.received_at)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t.batches.totalGoodsExCancel}</dt>
            <dd className="mt-1 whitespace-nowrap font-semibold tabular-nums">{formatVnd(sumPaidVnd)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t.batches.totalTransitLong}</dt>
            <dd className="mt-1 whitespace-nowrap font-semibold tabular-nums">{formatVnd(sumTransitVnd)}</dd>
          </div>
        </dl>

        {/* Optional batch invoices / receipts */}
        <div className="rounded-xl border border-border bg-surface p-4">
          <AttachmentGallery
            entityType="batch"
            entityId={batchDetail.batch.id}
            compact
          />
        </div>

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

        {/* Tracking codes & sub-batches + 1688 calculator */}
        <section className="rounded-xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <h3 className="text-sm font-semibold text-foreground">
                {t.batches.trackingTitle(batchDetail.tracking_codes.length)}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                if (showAddTracking) resetTrackingForm();
                else setShowAddTracking(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-border-strong px-2.5 py-1 text-xs font-medium text-subtle hover:bg-surface-hover"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.addTracking}
            </button>
          </div>

          {showAddTracking && (
            <form
              onSubmit={handleSaveTracking}
              className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg bg-surface-subtle p-3.5 sm:grid-cols-4"
            >
              <input className={`${inputClass} col-span-2 font-mono`} placeholder={t.batches.trackingPlaceholder} value={tcCode} onChange={(e) => setTcCode(e.target.value)} />
              <input className={inputClass} placeholder={lang === "en" ? "Sub-batch (e.g. 1-1)" : "Đợt con (vd: 1-1, 6-2)"} value={tcSubBatch} onChange={(e) => setTcSubBatch(e.target.value)} />
              <input className={inputClass} placeholder={lang === "en" ? "Parcel note/desc" : "Mô tả kiện (vd: về chậm hơn)"} value={tcDesc} onChange={(e) => setTcDesc(e.target.value)} />

              <div className="space-y-1 text-[11px] font-medium text-muted">
                <span>{t.batches.orderedAt}</span>
                <DateTimePicker value={tcOrderedAt} onChange={setTcOrderedAt} />
              </div>
              <div className="space-y-1 text-[11px] font-medium text-muted">
                <span>{t.batches.receivedAt}</span>
                <DateTimePicker value={tcReceivedAt} onChange={setTcReceivedAt} />
              </div>
              <label className="space-y-0.5 text-[11px] text-muted">
                <span>{t.batches.totalWeightG}</span>
                <input className={`${inputClass} tabular-nums`} placeholder="6466" value={tcTotalWeightG} onChange={(e) => setTcTotalWeightG(e.target.value)} />
              </label>
              <label className="space-y-0.5 text-[11px] text-muted">
                <span>{t.batches.totalShipVnd}</span>
                <input className={`${inputClass} tabular-nums`} placeholder="230820" value={tcTotalShipVnd} onChange={(e) => setTcTotalShipVnd(e.target.value)} />
              </label>

              <input className={`${inputClass} tabular-nums`} placeholder={t.batches.firstKg} value={tcFirstKg} onChange={(e) => setTcFirstKg(e.target.value)} />
              <input className={`${inputClass} tabular-nums`} placeholder={t.batches.extraKg} value={tcExtraKg} onChange={(e) => setTcExtraKg(e.target.value)} />
              <input className={`${inputClass} tabular-nums`} placeholder={t.batches.otherTax} value={tcTax} onChange={(e) => setTcTax(e.target.value)} />
              <div className="flex gap-1.5">
                <input className={`${inputClass} tabular-nums`} placeholder={t.batches.totalShipCny} value={tcTotalShipCny} onChange={(e) => setTcTotalShipCny(e.target.value)} />
                <button
                  type="button"
                  onClick={calc1688ShippingCny}
                  title={lang === "en" ? "Sum first kg + extra kg + tax" : "Cộng kg đầu + kg thêm + thuế"}
                  className="shrink-0 rounded-lg border border-border-strong bg-surface px-2 text-subtle hover:bg-surface-hover"
                >
                  <Calculator className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>

              <div className="col-span-2 flex justify-end gap-2 sm:col-span-4">
                <button type="button" onClick={resetTrackingForm} className="rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium">
                  {t.batches.cancel}
                </button>
                <button type="submit" disabled={busy} className="btn-accent rounded-lg px-3.5 py-1.5 text-xs font-medium disabled:opacity-50">
                  {t.batches.saveTracking}
                </button>
              </div>
            </form>
          )}

          {batchDetail.tracking_codes.length > 0 && (
            <ul className="mt-3 divide-y divide-border">
              {batchDetail.tracking_codes.map((tc) => (
                <li
                  key={tc.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-mono font-medium text-foreground">
                      {tc.sub_batch ? (
                        <span className="mr-1.5 rounded bg-accent-soft px-1.5 py-0.5 font-sans text-[11px] font-semibold text-accent">
                          {tc.sub_batch}
                        </span>
                      ) : null}
                      {tc.tracking_code}
                    </p>
                    <p className="text-muted tabular-nums">
                      {tc.ordered_at || tc.received_at
                        ? `${formatShortDate(tc.ordered_at)} → ${formatShortDate(tc.received_at)} (${formatWaitDuration(tc.ordered_at, tc.received_at)}) · `
                        : ""}
                      {t.batches.weightLabel}: {formatKgFromGrams(tc.total_weight_g)} ·{" "}
                      {t.batches.shipLabel}: {formatCnyFromFen(tc.total_shipping_cny_fen)} /{" "}
                      {formatVnd(tc.total_shipping_vnd)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAllocateShipping(tc.id)}
                      disabled={busy}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
                    >
                      <Scale className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t.batches.allocateByWeight}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditTracking(tc)}
                      disabled={busy}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
                      aria-label="Edit parcel"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTracking(tc.id)}
                      disabled={busy}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      aria-label="Delete parcel"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Shop orders */}
        <section className="rounded-xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <h3 className="text-sm font-semibold text-foreground">
                {t.batches.ordersTitle(orders.length)}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddOrder(false);
                  setShowBulkOrders((v) => !v);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Bulk add orders" : "Nhập nhiều đơn"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBulkOrders(false);
                  setShowAddOrder((v) => !v);
                }}
                className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.batches.addOrder}
              </button>
            </div>
          </div>

          {showBulkOrders && (
            <BulkOrdersGrid
              batchId={selectedBatchId}
              trackingCodes={batchDetail.tracking_codes}
              onClose={() => setShowBulkOrders(false)}
              onSaved={(count) => {
                setNotice(
                  lang === "en"
                    ? `Created ${count} shop orders.`
                    : `Đã tạo hàng loạt ${count} đơn hàng shop.`
                );
                void refreshSelectedBatch(selectedBatchId);
                void refreshBatches();
              }}
            />
          )}

          {showAddOrder && (
            <form
              onSubmit={handleCreateOrder}
              className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg bg-surface-subtle p-3 sm:grid-cols-3 lg:grid-cols-6"
            >
              <input className={inputClass} placeholder={t.batches.shopName} value={oShopName} onChange={(e) => setOShopName(e.target.value)} />
              <input className={`${inputClass} font-mono`} placeholder={t.batches.shopOrderCode} value={oOrderCode} onChange={(e) => setOOrderCode(e.target.value)} />
              <Select value={oTrackingId} onChange={(e) => setOTrackingId(e.target.value)}>
                <option value="">{t.batches.trackingOptional}</option>
                {batchDetail.tracking_codes.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.sub_batch ? `${tc.sub_batch} · ` : ""}
                    {tc.tracking_code}
                  </option>
                ))}
              </Select>
              <input
                className={`${inputClass} tabular-nums`}
                placeholder={t.batches.paidVndShort}
                value={oPaidVnd}
                onChange={(e) => {
                  setOPaidVnd(e.target.value);
                  if (!oFeeVnd.trim()) {
                    const est = estimateFxFeeVnd(
                      parseVnd(e.target.value),
                      prefs.defaultFxFeePercent
                    );
                    if (est > 0) setOFeeVnd(String(est));
                  }
                }}
              />
              <input className={`${inputClass} tabular-nums`} placeholder={t.batches.feeVndShort} value={oFeeVnd} onChange={(e) => setOFeeVnd(e.target.value)} />
              <input className={`${inputClass} tabular-nums`} placeholder={t.batches.weightGShort} value={oWeightG} onChange={(e) => setOWeightG(e.target.value)} />
              <div className="col-span-2 flex justify-end gap-2 sm:col-span-3 lg:col-span-6">
                <button type="button" onClick={() => setShowAddOrder(false)} className="rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium">
                  {t.batches.cancel}
                </button>
                <button type="submit" disabled={busy} className="btn-accent rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50">
                  {t.batches.createOrder}
                </button>
              </div>
            </form>
          )}

          {orders.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              {t.batches.noOrders}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted">
                    <th className="py-2 pr-3 font-medium">{t.batches.colShopOrder}</th>
                    <th className="py-2 pr-3 font-medium">{t.batches.colStatus}</th>
                    <th className="py-2 pr-3 font-medium">{t.batches.colTracking}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t.batches.colWeight}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t.batches.colPaid}</th>
                    <th className="py-2 pr-2 text-right font-medium">{t.batches.colTransit}</th>
                    <th className="py-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {orders.map((o) => {
                    const active = selectedOrderId === o.id;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => setSelectedOrderId(o.id)}
                        className={`cursor-pointer transition ${
                          active
                            ? "bg-accent-soft"
                            : "hover:bg-surface-hover"
                        } ${o.status === "cancelled" ? "opacity-60" : ""}`}
                      >
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-foreground">
                            {o.shop_name || t.batches.unnamedShop}
                          </p>
                          {o.shop_order_code && (
                            <p className="font-mono text-xs text-muted">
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
                        <td className="py-2.5 pr-3 font-mono text-xs text-subtle">
                          {o.tracking_code_id
                            ? trackingMap.get(o.tracking_code_id) ?? "—"
                            : "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-xs tabular-nums text-subtle">
                          {formatKgFromGrams(o.weight_g)}
                          {o.weight_share_bps != null
                            ? ` (${formatBpsPercent(o.weight_share_bps)})`
                            : ""}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-medium tabular-nums">
                          {formatVnd(o.paid_vnd)}
                        </td>
                        <td className="py-2.5 pr-2 text-right tabular-nums text-subtle">
                          {formatVnd(o.transit_shipping_vnd)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => void handleDuplicateOrder(e, o.id)}
                            disabled={busy}
                            title={lang === "en" ? "Duplicate order" : "Nhân bản đơn"}
                            className="rounded p-1 text-muted hover:bg-surface-hover hover:text-foreground"
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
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
            onSelectOrder={(id) => setSelectedOrderId(id)}
            onChanged={() => {
              void refreshSelectedBatch(selectedBatchId);
              void refreshBatches();
            }}
          />
        )}
      </div>
    );
  }

  // --- Top-level Batches & Sheet-2 Overview ---
  const filteredBatches =
    platformFilter === "all"
      ? batches
      : batches.filter((b) => b.platform === platformFilter);
  const filteredOverview =
    platformFilter === "all"
      ? overviewRows
      : overviewRows.filter((r) => r.platform === platformFilter);

  const totalOrders = filteredBatches.reduce((s, b) => s + b.order_count, 0);
  const totalPaid = filteredBatches.reduce((s, b) => s + b.total_paid_vnd, 0);
  const totalTransit = filteredBatches.reduce((s, b) => s + b.total_transit_shipping_vnd, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.batches.title}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {t.batches.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-9 items-center rounded-md border border-border bg-surface-subtle p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("batches")}
              className={`inline-flex h-full items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium transition-colors ${
                viewMode === "batches"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.75} />
              {lang === "en" ? "Batches" : "Danh sách đợt"}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("overview")}
              className={`inline-flex h-full items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium transition-colors ${
                viewMode === "overview"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <TableProperties className="h-3.5 w-3.5" strokeWidth={1.75} />
              {lang === "en" ? "Overview" : "Bảng tổng hợp"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateBatch((v) => !v)}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t.batches.createBatch}
          </button>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.batches.visibleCount}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{filteredBatches.length}</dd>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.batches.totalOrders}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{totalOrders}</dd>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.batches.totalGoods}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{formatVnd(totalPaid)}</dd>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-xs text-muted">{t.batches.totalTransit}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{formatVnd(totalTransit)}</dd>
        </div>
      </dl>

      {showCreateBatch && (
        <form
          onSubmit={handleCreateBatch}
          className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          <label className="space-y-1 text-xs font-medium text-subtle">
            <span>{t.batches.batchCodeReq}</span>
            <input className={inputClass} placeholder="ĐỢT 7" value={bCode} onChange={(e) => setBCode(e.target.value)} />
          </label>
          <label className="space-y-1 text-xs font-medium text-subtle">
            <span>{t.batches.subBatch}</span>
            <input className={inputClass} placeholder="7-1" value={bSubBatch} onChange={(e) => setBSubBatch(e.target.value)} />
          </label>
          <div className="space-y-1 text-xs font-medium text-muted">
            <span>{t.batches.platform}</span>
            <Select value={bPlatform} onChange={(e) => setBPlatform(e.target.value)}>
              <option value="taobao">Taobao</option>
              <option value="1688">1688</option>
              <option value="other">{t.status.platformOther}</option>
            </Select>
          </div>
          <div className="space-y-1 text-xs font-medium text-muted">
            <span>{t.batches.orderedAt}</span>
            <DateTimePicker value={bOrderedAt} onChange={setBOrderedAt} />
          </div>
          <div className="space-y-1 text-xs font-medium text-muted">
            <span>{t.batches.receivedAt}</span>
            <DateTimePicker value={bReceivedAt} onChange={setBReceivedAt} />
          </div>
          <label className="space-y-1 text-xs font-medium text-subtle">
            <span>{t.batches.description}</span>
            <input className={inputClass} placeholder={t.batches.descPlaceholder} value={bDesc} onChange={(e) => setBDesc(e.target.value)} />
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
            <button type="button" onClick={() => setShowCreateBatch(false)} className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground">
              {t.batches.cancel}
            </button>
            <button type="submit" disabled={busy} className="btn-accent inline-flex h-8 items-center rounded-md px-3.5 text-xs font-medium disabled:opacity-50">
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

      <div className="flex flex-wrap items-center justify-between gap-2">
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
                    ? "bg-foreground text-background"
                    : "border border-border bg-surface text-subtle hover:bg-surface-hover"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <TableLayoutPicker
          layout={viewMode === "overview" ? overviewLayout : listLayout}
        />
      </div>

      {loading ? (
        <p className="py-8 text-sm text-muted">
          {t.batches.loadingList}
        </p>
      ) : filteredBatches.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-10 text-center">
          <p className="text-sm font-medium text-foreground">
            {t.batches.emptyTitle}
          </p>
          <p className="mt-1 text-xs text-muted">
            {t.batches.emptyDesc}
          </p>
        </div>
      ) : viewMode === "overview" ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table
            style={{ width: `${overviewLayout.totalWidth}px`, minWidth: "100%" }}
            className="table-fixed border-collapse text-left text-xs"
          >
            <TableColGroup layout={overviewLayout} />
            <thead>
              <tr className="border-b border-border text-muted">
                {overviewLayout.visibleColumns.map((col) => (
                  <ResizableTh
                    key={col.key}
                    column={col}
                    layout={overviewLayout}
                    draggingKey={dragCol}
                    onDragKeyChange={setDragCol}
                    className="px-3 py-2.5"
                  />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredOverview.map((r, i) => (
                <tr
                  key={`${r.batch_id}-${r.tracking_id ?? i}`}
                  onClick={() => setSelectedBatchId(r.batch_id)}
                  className="cursor-pointer transition hover:bg-surface-hover"
                >
                  {overviewLayout.visibleColumns.map((col) => {
                    switch (col.key) {
                      case "batch":
                        return (
                          <td key={col.key} className="overflow-hidden px-3 py-2.5">
                            <p className="truncate font-semibold text-foreground">
                              {r.sub_batch || r.batch_code}
                            </p>
                            {r.description && (
                              <p
                                title={r.description}
                                className="truncate text-[11px] text-muted"
                              >
                                {r.description}
                              </p>
                            )}
                          </td>
                        );
                      case "tracking":
                        return (
                          <td key={col.key} className="truncate px-3 py-2.5 font-mono text-[11px] text-subtle">
                            {r.tracking_code || "—"}
                          </td>
                        );
                      case "dates":
                        return (
                          <td key={col.key} className="px-3 py-2.5 tabular-nums text-subtle">
                            <div className="truncate">{formatShortDate(r.ordered_at)}</div>
                            <div className="truncate text-[11px] text-muted">{formatShortDate(r.received_at)}</div>
                          </td>
                        );
                      case "wait":
                        return (
                          <td key={col.key} className="truncate px-3 py-2.5 tabular-nums">
                            {formatWaitDuration(r.ordered_at, r.received_at)}
                          </td>
                        );
                      case "platform":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3 py-2.5">
                            {platformLabel(r.platform)}
                          </td>
                        );
                      case "shops":
                        return (
                          <td key={col.key} className="truncate px-3 py-2.5 text-right tabular-nums">
                            <span className="font-medium">{r.shop_count}</span> / {r.total_item_qty}
                          </td>
                        );
                      case "paid":
                        return (
                          <td key={col.key} className="truncate px-3 py-2.5 text-right font-semibold tabular-nums">
                            {formatVnd(r.total_paid_vnd)}
                          </td>
                        );
                      case "netOrder":
                        return (
                          <td key={col.key} className="px-3 py-2.5 text-right tabular-nums">
                            <div className="truncate">{formatCnyFromFen(r.net_order_cny_fen)}</div>
                            <div className="truncate text-[11px] text-muted">
                              {formatVnd(r.net_paid_vnd)}
                            </div>
                          </td>
                        );
                      case "rates":
                        return (
                          <td key={col.key} className="px-3 py-2.5 text-right tabular-nums">
                            <div className="truncate">{r.exchange_rate_base_vnd > 0 ? formatVnd(r.exchange_rate_base_vnd) : "—"}</div>
                            <div className="truncate text-[11px] text-accent">
                              {r.exchange_rate_effective_vnd > 0 ? formatVnd(r.exchange_rate_effective_vnd) : "—"}
                            </div>
                          </td>
                        );
                      case "clothing":
                        return (
                          <td key={col.key} className="px-3 py-2.5 text-right tabular-nums">
                            <div className="truncate">{formatCnyFromFen(r.items_gross_cny_fen)}</div>
                            <div className="truncate text-[11px] text-muted">
                              {formatVnd(r.items_gross_vnd)}
                            </div>
                          </td>
                        );
                      case "discounts":
                        return (
                          <td key={col.key} className="px-3 py-2.5 text-right tabular-nums">
                            <div className="truncate">{formatCnyFromFen(r.discount_voucher_cny_fen)}</div>
                            {r.discount_ship_cny_fen > 0 && (
                              <div className="truncate text-[11px] text-muted">
                                ship {formatCnyFromFen(r.discount_ship_cny_fen)}
                              </div>
                            )}
                          </td>
                        );
                      case "shipping":
                        return (
                          <td key={col.key} className="px-3 py-2.5 text-right tabular-nums">
                            <div className="truncate">
                              {formatCnyFromFen(r.domestic_shipping_cny_fen)} / {formatVnd(r.transit_shipping_vnd)}
                            </div>
                            <div className="truncate text-[11px] text-muted">
                              {formatVnd(r.total_payment_fee_vnd)}
                            </div>
                          </td>
                        );
                      default:
                        return null;
                    }
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table
            style={{ width: `${listLayout.totalWidth}px`, minWidth: "100%" }}
            className="table-fixed border-collapse text-left text-sm"
          >
            <TableColGroup layout={listLayout} />
            <thead>
              <tr className="border-b border-border text-xs text-muted">
                {listLayout.visibleColumns.map((col) => (
                  <ResizableTh
                    key={col.key}
                    column={col}
                    layout={listLayout}
                    draggingKey={dragCol}
                    onDragKeyChange={setDragCol}
                    className="px-4 py-3"
                  />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredBatches.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => setSelectedBatchId(b.id)}
                  className="cursor-pointer transition hover:bg-surface-hover"
                >
                  {listLayout.visibleColumns.map((col) => {
                    switch (col.key) {
                      case "batch":
                        return (
                          <td key={col.key} className="overflow-hidden px-4 py-3">
                            <p className="truncate font-semibold text-foreground">
                              {b.batch_code}
                              {b.sub_batch ? (
                                <span className="ml-1.5 text-xs font-normal text-muted">
                                  ({b.sub_batch})
                                </span>
                              ) : null}
                            </p>
                            {b.description && (
                              <p
                                title={b.description}
                                className="mt-0.5 truncate text-xs text-muted"
                              >
                                {b.description}
                              </p>
                            )}
                          </td>
                        );
                      case "platform":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-subtle">
                            {platformLabel(b.platform)}
                          </td>
                        );
                      case "wait":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-xs tabular-nums text-subtle">
                            {formatWaitDuration(b.ordered_at, b.received_at)}
                          </td>
                        );
                      case "orders":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-right tabular-nums">
                            {b.order_count}
                          </td>
                        );
                      case "goods":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">
                            {formatVnd(b.total_paid_vnd)}
                          </td>
                        );
                      case "transit":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-4 py-3 text-right tabular-nums text-subtle">
                            {formatVnd(b.total_transit_shipping_vnd)}
                          </td>
                        );
                      default:
                        return null;
                    }
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
