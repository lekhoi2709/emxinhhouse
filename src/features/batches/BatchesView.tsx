import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  ChevronRight,
  Clock,
  Copy,
  Layers,
  List,
  Package,
  Paperclip,
  Pencil,
  Plus,
  Scale,
  Store,
  TableProperties,
  Trash2,
  Truck,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { NavSection, WorkspaceId } from "@/components/ui/Sidebar";
import { StatsStrip } from "@/components/ui/StatsStrip";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
  useTableSort,
} from "@/components/ui/TableControls";
import { EmptyState, TableSkeleton } from "@/components/ui/TableSkeleton";
import { StatusDot, StatusDotTone } from "@/components/ui/StatusDot";
import { useToast } from "@/components/ui/Toast";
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
import { getCached, setCached } from "@/lib/viewCache";
import {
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
import { BatchExcelView } from "./BatchExcelView";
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

interface BatchesViewProps {
  onNavigate?: (section: NavSection, workspace?: WorkspaceId) => void;
}

export function BatchesView({ onNavigate }: BatchesViewProps = {}) {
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

  const batchOrdersColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "shop", label: t.batches.colShopOrder, defaultWidth: 250, minWidth: 150, locked: true },
      { key: "status", label: t.batches.colStatus, defaultWidth: 120, minWidth: 96 },
      { key: "tracking", label: t.batches.colTracking, defaultWidth: 160, minWidth: 110 },
      { key: "weight", label: t.batches.colWeight, defaultWidth: 135, minWidth: 96, align: "right" },
      { key: "paid", label: t.batches.colPaid, defaultWidth: 145, minWidth: 110, align: "right" },
      { key: "transit", label: t.batches.colTransit, defaultWidth: 135, minWidth: 105, align: "right" },
    ],
    [t]
  );

  const listLayout = useTableLayout("batches_list", listColumnSpecs);
  const overviewLayout = useTableLayout("batches_overview", overviewColumnSpecs);
  const batchOrdersLayout = useTableLayout("batch_orders", batchOrdersColumnSpecs);
  const toast = useToast();
  const { sort: listSort, toggleSort: toggleListSort } = useTableSort();
  const { sort: orderSort, toggleSort: toggleOrderSort } = useTableSort();
  const cachedBatches = getCached<{ batches: BatchSummary[]; overviewRows: BatchOverviewRow[] }>("batches");
  const [batches, setBatches] = useState<BatchSummary[]>(cachedBatches?.batches ?? []);
  const [overviewRows, setOverviewRows] = useState<BatchOverviewRow[]>(cachedBatches?.overviewRows ?? []);
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(() => {
    const initial = getCached<number | null>("batches:initial_batch_id");
    if (initial != null) {
      setCached("batches:initial_batch_id", null);
      return initial;
    }
    return null;
  });
  const [batchDetail, setBatchDetail] = useState<BatchDetail | null>(null);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [detailOrdersMode, setDetailOrdersMode] = useState<"list" | "excel">(() => {
    const initialMode = getCached<"list" | "excel" | null>(
      "batches:initial_orders_mode"
    );
    if (initialMode) {
      setCached("batches:initial_orders_mode", null);
      return initialMode;
    }
    return "list";
  });
  const [excelRefreshKey, setExcelRefreshKey] = useState(0);

  const [loading, setLoading] = useState(!cachedBatches);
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

  // Single vs Bulk add order & batch attachments modal
  const [showAddOrder, setShowAddOrder] = useState(false);
  const [showBulkOrders, setShowBulkOrders] = useState(false);
  const [showBatchAttachments, setShowBatchAttachments] = useState(false);
  const [pendingDeleteBatch, setPendingDeleteBatch] = useState<{ id: number; code: string } | null>(null);
  const [pendingDeleteTracking, setPendingDeleteTracking] = useState<TrackingCode | null>(null);
  const [oShopName, setOShopName] = useState("");
  const [oOrderCode, setOOrderCode] = useState("");
  const [oTrackingId, setOTrackingId] = useState("");
  const [oPaidVnd, setOPaidVnd] = useState("");
  const [oFeeVnd, setOFeeVnd] = useState("");
  const [oWeightG, setOWeightG] = useState("");

  const platformLabel = (p: string) =>
    p === "taobao" ? "Taobao" : p === "1688" ? "1688" : t.status.platformOther;

  const orderStatusTone = (s: string): StatusDotTone => {
    switch (s) {
      case "ordered":
        return "warning";
      case "in_transit":
        return "info";
      case "received":
        return "success";
      default:
        return "neutral";
    }
  };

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
    if (!getCached("batches")) {
      setLoading(true);
    }
    setError(null);
    try {
      const [list, ov] = await Promise.all([listBatches(), listBatchOverview()]);
      setCached("batches", { batches: list, overviewRows: ov });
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
      toast.success(lang === "en" ? "Batch updated." : "Đã cập nhật thông tin đợt hàng.");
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
      toast.success(t.batches.allocatedNotice(result.length));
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
    "h-9 w-full rounded-lg border border-border-strong/90 bg-surface px-3 text-xs text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15";

  const filteredBatches = useMemo(() => {
    const base =
      platformFilter === "all"
        ? batches
        : batches.filter((b) => b.platform === platformFilter);
    if (!listSort) return base;
    const mul = listSort.dir === "asc" ? 1 : -1;
    return [...base].sort((a, b) => {
      switch (listSort.key) {
        case "batch":
          return a.batch_code.localeCompare(b.batch_code) * mul;
        case "platform":
          return a.platform.localeCompare(b.platform) * mul;
        case "orders":
          return (a.order_count - b.order_count) * mul;
        case "goods":
          return (a.total_paid_vnd - b.total_paid_vnd) * mul;
        case "transit":
          return (a.total_transit_shipping_vnd - b.total_transit_shipping_vnd) * mul;
        default:
          return 0;
      }
    });
  }, [batches, platformFilter, listSort]);

  const filteredOverview =
    platformFilter === "all"
      ? overviewRows
      : overviewRows.filter((r) => r.platform === platformFilter);

  // --- Batch detail drill-down ---
  if (selectedBatchId != null && batchDetail) {
    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const receivedCount = activeOrders.filter((o) => o.status === "received").length;
    const totalActiveOrders = activeOrders.length;
    const receivePct =
      totalActiveOrders > 0 ? Math.round((receivedCount / totalActiveOrders) * 100) : 0;
    const sumPaidVnd = activeOrders.reduce((s, o) => s + o.paid_vnd, 0);
    const sumTransitVnd = activeOrders.reduce((s, o) => s + o.transit_shipping_vnd, 0);
    const trackingMap = new Map(
      batchDetail.tracking_codes.map((tc) => [
        tc.id,
        tc.sub_batch ? `${tc.sub_batch} · ${tc.tracking_code}` : tc.tracking_code,
      ])
    );
    const sortedOrders = !orderSort
      ? orders
      : [...orders].sort((a, b) => {
          const mul = orderSort.dir === "asc" ? 1 : -1;
          switch (orderSort.key) {
            case "shop":
              return (a.shop_name || "").localeCompare(b.shop_name || "") * mul;
            case "status":
              return a.status.localeCompare(b.status) * mul;
            case "weight":
              return ((a.weight_g ?? 0) - (b.weight_g ?? 0)) * mul;
            case "paid":
              return (a.paid_vnd - b.paid_vnd) * mul;
            case "transit":
              return (a.transit_shipping_vnd - b.transit_shipping_vnd) * mul;
            default:
              return 0;
          }
        });

    return (
      <div className="space-y-4">
        <PageHeader
          backAction={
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
              className="inline-flex items-center gap-1 text-xs font-medium text-muted transition hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.backToList}
            </button>
          }
          title={
            <>
              {batchDetail.batch.batch_code}
              {batchDetail.batch.sub_batch ? ` (${batchDetail.batch.sub_batch})` : ""}
              <span className="ml-2.5 text-sm font-normal text-muted">
                {platformLabel(batchDetail.batch.platform)}
              </span>
            </>
          }
          subtitle={batchDetail.batch.description || t.batches.noDesc}
          actions={
            <>
              <button
                type="button"
                onClick={() => setShowBatchAttachments(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Paperclip className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Receipts" : "Chứng từ"}
              </button>
              <button
                type="button"
                onClick={() => openEditBatchForm()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Edit batch" : "Sửa đợt"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingDeleteBatch({
                    id: batchDetail.batch.id,
                    code: batchDetail.batch.batch_code,
                  })
                }
                disabled={busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.batches.deleteBatch}
              </button>
            </>
          }
        />

        <Modal
          open={editingBatch}
          onClose={() => setEditingBatch(false)}
          size="lg"
          title={lang === "en" ? "Edit import batch" : "Sửa thông tin đợt nhập"}
        >
          <form onSubmit={handleSaveEditBatch}>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">{t.batches.batchCodeReq}</span>
                <input className={inputClass} value={bCode} onChange={(e) => setBCode(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">{t.batches.subBatch}</span>
                <input className={inputClass} value={bSubBatch} onChange={(e) => setBSubBatch(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">{t.batches.platform}</span>
                <Select value={bPlatform} onChange={(e) => setBPlatform(e.target.value)}>
                  <option value="taobao">Taobao</option>
                  <option value="1688">1688</option>
                  <option value="other">{t.status.platformOther}</option>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">{t.batches.orderedAt}</span>
                <DateTimePicker value={bOrderedAt} onChange={setBOrderedAt} />
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">{t.batches.receivedAt}</span>
                <DateTimePicker value={bReceivedAt} onChange={setBReceivedAt} />
              </div>
              <div className="flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">{t.batches.description}</span>
                <input className={inputClass} value={bDesc} onChange={(e) => setBDesc(e.target.value)} />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-border/80 pt-4">
              <button
                type="button"
                onClick={() => setEditingBatch(false)}
                className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                {t.batches.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
              >
                {t.batches.saveBatch}
              </button>
            </div>
          </form>
        </Modal>

        <Modal
          open={showBatchAttachments}
          onClose={() => setShowBatchAttachments(false)}
          size="lg"
          title={lang === "en" ? "Batch receipts & documents" : "Chứng từ & hoá đơn đợt nhập"}
          subtitle={batchDetail.batch.batch_code}
        >
          <AttachmentGallery
            entityType="batch"
            entityId={batchDetail.batch.id}
          />
        </Modal>

        <div className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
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

          {totalActiveOrders > 0 && (
            <div className="mt-3.5 border-t border-border pt-3">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-muted">
                  {lang === "en" ? "Receiving progress" : "Tiến độ nhận hàng"}
                </span>
                <span className="font-medium tabular-nums text-foreground">
                  {lang === "en"
                    ? `${receivedCount} / ${totalActiveOrders} orders received`
                    : `Đã nhận ${receivedCount} / ${totalActiveOrders} đơn`}{" "}
                  <span className="text-muted">({receivePct}%)</span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    receivePct === 100 ? "bg-emerald-500" : "bg-[var(--accent)]"
                  }`}
                  style={{ width: `${receivePct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
        {error && <AlertBanner tone="error">{error}</AlertBanner>}

        {/* Tracking codes & sub-batches + 1688 calculator */}
        <section className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {t.batches.trackingTitle(batchDetail.tracking_codes.length)}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                resetTrackingForm();
                setShowAddTracking(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.batches.addTracking}
            </button>
          </div>

          <Modal
            open={showAddTracking}
            onClose={resetTrackingForm}
            size="lg"
            title={
              editingTrackingId
                ? lang === "en"
                  ? "Edit tracking parcel"
                  : "Sửa kiện trung chuyển"
                : lang === "en"
                  ? "Add tracking parcel"
                  : "Thêm kiện trung chuyển"
            }
          >
            <form onSubmit={handleSaveTracking}>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1.5 text-xs sm:col-span-2">
                  <span className="h-4 font-medium text-subtle">{t.batches.trackingPlaceholder}</span>
                  <input className={`${inputClass} font-mono`} placeholder="1236337177" value={tcCode} onChange={(e) => setTcCode(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.subBatch}</span>
                  <input className={inputClass} placeholder={lang === "en" ? "e.g. 1-1" : "VD: 1-1, 6-2"} value={tcSubBatch} onChange={(e) => setTcSubBatch(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{lang === "en" ? "Parcel note" : "Mô tả kiện"}</span>
                  <input className={inputClass} placeholder={lang === "en" ? "Optional note" : "VD: về chậm hơn"} value={tcDesc} onChange={(e) => setTcDesc(e.target.value)} />
                </div>

                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.orderedAt}</span>
                  <DateTimePicker value={tcOrderedAt} onChange={setTcOrderedAt} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.receivedAt}</span>
                  <DateTimePicker value={tcReceivedAt} onChange={setTcReceivedAt} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.totalWeightG}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="6466" value={tcTotalWeightG} onChange={(e) => setTcTotalWeightG(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.totalShipVnd}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="230820" value={tcTotalShipVnd} onChange={(e) => setTcTotalShipVnd(e.target.value)} />
                </div>

                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.firstKg}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="0.00" value={tcFirstKg} onChange={(e) => setTcFirstKg(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.extraKg}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="0.00" value={tcExtraKg} onChange={(e) => setTcExtraKg(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.otherTax}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="0.00" value={tcTax} onChange={(e) => setTcTax(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.totalShipCny}</span>
                  <div className="flex items-center gap-1.5">
                    <input className={`${inputClass} tabular-nums`} placeholder="0.00" value={tcTotalShipCny} onChange={(e) => setTcTotalShipCny(e.target.value)} />
                    <button
                      type="button"
                      onClick={calc1688ShippingCny}
                      title={lang === "en" ? "Sum first kg + extra kg + tax" : "Cộng kg đầu + kg thêm + thuế"}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border-strong bg-surface text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      <Calculator className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2 border-t border-border/80 pt-4">
                <button
                  type="button"
                  onClick={resetTrackingForm}
                  className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                >
                  {t.batches.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
                >
                  {t.batches.saveTracking}
                </button>
              </div>
            </form>
          </Modal>

          {batchDetail.tracking_codes.length > 0 && (
            <ul className="mt-3 divide-y divide-border">
              {batchDetail.tracking_codes.map((tc) => {
                const linkedOrders = activeOrders.filter(
                  (o) => o.tracking_code_id === tc.id
                );
                const hasShipCost =
                  (tc.total_shipping_vnd ?? 0) > 0 ||
                  (tc.total_shipping_cny_fen ?? 0) > 0;
                const allocatedVnd = linkedOrders.reduce(
                  (s, o) => s + o.transit_shipping_vnd,
                  0
                );
                const needsAllocation =
                  hasShipCost && linkedOrders.length > 0 && allocatedVnd === 0;
                return (
                  <li
                    key={tc.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="flex flex-wrap items-center gap-1.5 font-mono font-medium text-foreground">
                        {tc.sub_batch ? (
                          <span className="rounded bg-accent-soft px-1.5 py-0.5 font-sans text-[11px] font-semibold text-accent">
                            {tc.sub_batch}
                          </span>
                        ) : null}
                        <span>{tc.tracking_code}</span>
                        {needsAllocation && (
                          <span className="rounded-md border border-amber-300/80 bg-amber-50 px-1.5 py-0.5 font-sans text-[10.5px] font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300">
                            {lang === "en" ? "Unallocated shipping" : "Chưa phân bổ ship"}
                          </span>
                        )}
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
                        className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                          needsAllocation
                            ? "border-amber-300 bg-amber-50/70 text-amber-800 hover:bg-amber-100/80 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                            : "border-border-strong bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                        }`}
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
                        onClick={() => setPendingDeleteTracking(tc)}
                        disabled={busy}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        aria-label="Delete parcel"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Shop orders — flush single-border card (no nested table frame) */}
        <section className="atelier-sheet overflow-hidden rounded-2xl border border-border/90 bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {t.batches.ordersTitle(orders.length)}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-8 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDetailOrdersMode("list")}
                  className={`inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 font-medium transition-all ${
                    detailOrdersMode === "list"
                      ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  <List className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{lang === "en" ? "Orders" : "Danh sách"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailOrdersMode("excel")}
                  className={`inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 font-medium transition-all ${
                    detailOrdersMode === "excel"
                      ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  <TableProperties className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{lang === "en" ? "Excel sheet" : "Bảng Excel"}</span>
                </button>
              </div>
              {detailOrdersMode === "list" && (
                <TableLayoutPicker layout={batchOrdersLayout} />
              )}
              <button
                type="button"
                onClick={() => {
                  setShowAddOrder(false);
                  setShowBulkOrders((v) => !v);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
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
                className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.batches.addOrder}
              </button>
            </div>
          </div>

          <Modal
            open={showBulkOrders}
            onClose={() => setShowBulkOrders(false)}
            size="2xl"
            title={lang === "en" ? "Bulk Add Shop Orders" : "Nhập nhanh nhiều đơn shop"}
            subtitle={batchDetail.batch.batch_code}
          >
            <BulkOrdersGrid
              batchId={selectedBatchId}
              trackingCodes={batchDetail.tracking_codes}
              onClose={() => setShowBulkOrders(false)}
              onSaved={(count) => {
                toast.success(
                  lang === "en"
                    ? `Created ${count} shop orders.`
                    : `Đã tạo hàng loạt ${count} đơn hàng shop.`
                );
                void refreshSelectedBatch(selectedBatchId);
                void refreshBatches();
              }}
            />
          </Modal>

          <Modal
            open={showAddOrder}
            onClose={() => setShowAddOrder(false)}
            size="lg"
            title={t.batches.addOrder}
            subtitle={batchDetail.batch.batch_code}
          >
            <form onSubmit={handleCreateOrder}>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.shopName}</span>
                  <input className={inputClass} placeholder={t.batches.shopName} value={oShopName} onChange={(e) => setOShopName(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.shopOrderCode}</span>
                  <input className={`${inputClass} font-mono`} placeholder={t.batches.shopOrderCode} value={oOrderCode} onChange={(e) => setOOrderCode(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.colTracking}</span>
                  <Select value={oTrackingId} onChange={(e) => setOTrackingId(e.target.value)}>
                    <option value="">{t.batches.trackingOptional}</option>
                    {batchDetail.tracking_codes.map((tc) => (
                      <option key={tc.id} value={tc.id}>
                        {tc.sub_batch ? `${tc.sub_batch} · ` : ""}
                        {tc.tracking_code}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.paidVndShort}</span>
                  <input
                    className={`${inputClass} tabular-nums`}
                    placeholder="0"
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
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.feeVndShort}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="0" value={oFeeVnd} onChange={(e) => setOFeeVnd(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">{t.batches.weightGShort}</span>
                  <input className={`${inputClass} tabular-nums`} placeholder="0" value={oWeightG} onChange={(e) => setOWeightG(e.target.value)} />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2 border-t border-border/80 pt-4">
                <button
                  type="button"
                  onClick={() => setShowAddOrder(false)}
                  className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                >
                  {t.batches.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
                >
                  {t.batches.createOrder}
                </button>
              </div>
            </form>
          </Modal>

          {detailOrdersMode === "excel" ? (
            <BatchExcelView
              batchDetail={batchDetail}
              orders={orders}
              refreshKey={excelRefreshKey}
              onSelectOrder={(id) => setSelectedOrderId(id)}
              onDataChanged={() => {
                void refreshSelectedBatch(selectedBatchId);
                void refreshBatches();
              }}
              onOpenCalculator={(formulaKey) => {
                setCached("calculator:open_batch_formula", {
                  key: formulaKey,
                  returnBatchId: selectedBatchId,
                });
                onNavigate?.("calculator", "finance");
              }}
            />
          ) : orders.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">
              {t.batches.noOrders}
            </p>
          ) : (
            <div className="max-h-[calc(100vh-340px)] overflow-auto">
              <table
                style={{ width: `${batchOrdersLayout.totalWidth + 68}px`, minWidth: "100%" }}
                className="atelier-table table-fixed"
              >
                <TableColGroup layout={batchOrdersLayout} trailingActionWidth={68} />
                <thead className="sticky top-0 z-10 bg-surface">
                  <tr>
                    {batchOrdersLayout.visibleColumns.map((col) => (
                      <ResizableTh
                        key={col.key}
                        column={col}
                        layout={batchOrdersLayout}
                        draggingKey={dragCol}
                        onDragKeyChange={setDragCol}
                        sortable={col.key !== "tracking"}
                        sort={orderSort}
                        onSort={toggleOrderSort}
                      />
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sortedOrders.map((o) => {
                    const active = selectedOrderId === o.id;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => setSelectedOrderId(o.id)}
                        className={`group/row cursor-pointer ${
                          active ? "bg-accent-soft" : ""
                        } ${o.status === "cancelled" ? "opacity-60" : ""}`}
                      >
                        {batchOrdersLayout.visibleColumns.map((col) => {
                          switch (col.key) {
                            case "shop":
                              return (
                                <td key={col.key} className="overflow-hidden">
                                  <p className="truncate font-medium text-foreground">
                                    {o.shop_name || t.batches.unnamedShop}
                                  </p>
                                  {o.shop_order_code && (
                                    <p className="truncate font-mono text-[11.5px] text-muted">
                                      {o.shop_order_code}
                                    </p>
                                  )}
                                </td>
                              );
                            case "status":
                              return (
                                <td key={col.key} className="whitespace-nowrap">
                                  <StatusDot tone={orderStatusTone(o.status)}>
                                    {orderStatusLabel(o.status)}
                                  </StatusDot>
                                </td>
                              );
                            case "tracking":
                              return (
                                <td key={col.key} className="truncate font-mono text-xs text-subtle">
                                  {o.tracking_code_id
                                    ? trackingMap.get(o.tracking_code_id) ?? "—"
                                    : "—"}
                                </td>
                              );
                            case "weight":
                              return (
                                <td key={col.key} className="truncate text-right text-xs tabular-nums text-subtle">
                                  {formatKgFromGrams(o.weight_g)}
                                  {o.weight_share_bps != null
                                    ? ` (${formatBpsPercent(o.weight_share_bps)})`
                                    : ""}
                                </td>
                              );
                            case "paid":
                              return (
                                <td key={col.key} className="truncate text-right font-medium tabular-nums text-foreground">
                                  {formatVnd(o.paid_vnd)}
                                </td>
                              );
                            case "transit":
                              return (
                                <td key={col.key} className="truncate text-right tabular-nums text-subtle">
                                  {formatVnd(o.transit_shipping_vnd)}
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                        <td className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={(e) => void handleDuplicateOrder(e, o.id)}
                              disabled={busy}
                              title={lang === "en" ? "Duplicate order" : "Nhân bản đơn"}
                              className="rounded-lg p-1 text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
                            >
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                            <ChevronRight
                              className="h-3.5 w-3.5 text-muted/70 transition-transform duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-foreground"
                              strokeWidth={1.75}
                            />
                          </div>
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
              setExcelRefreshKey((k) => k + 1);
              void refreshSelectedBatch(selectedBatchId);
              void refreshBatches();
            }}
          />
        )}

        <ConfirmDialog
          open={pendingDeleteBatch != null}
          onClose={() => setPendingDeleteBatch(null)}
          onConfirm={async () => {
            if (!pendingDeleteBatch) return;
            const id = pendingDeleteBatch.id;
            setPendingDeleteBatch(null);
            await handleDeleteBatch(id);
          }}
          busy={busy}
          title={lang === "en" ? "Delete import batch?" : "Xoá đợt nhập hàng?"}
          description={
            lang === "en"
              ? `This permanently deletes "${pendingDeleteBatch?.code}" and its shop orders.`
              : `Thao tác này sẽ xoá vĩnh viễn đợt "${pendingDeleteBatch?.code}" cùng các đơn shop bên trong.`
          }
          confirmLabel={t.batches.deleteBatch}
        />

        <ConfirmDialog
          open={pendingDeleteTracking != null}
          onClose={() => setPendingDeleteTracking(null)}
          onConfirm={async () => {
            if (!pendingDeleteTracking) return;
            const id = pendingDeleteTracking.id;
            setPendingDeleteTracking(null);
            await handleDeleteTracking(id);
          }}
          busy={busy}
          title={lang === "en" ? "Delete tracking parcel?" : "Xoá kiện trung chuyển?"}
          description={
            lang === "en"
              ? `Remove tracking code "${pendingDeleteTracking?.tracking_code}" from this batch?`
              : `Xoá mã vận đơn "${pendingDeleteTracking?.tracking_code}" khỏi đợt nhập này?`
          }
          confirmLabel={lang === "en" ? "Delete parcel" : "Xoá kiện"}
        />
      </div>
    );
  }

  // --- Top-level Batches & Sheet-2 Overview ---
  const totalOrders = filteredBatches.reduce((s, b) => s + b.order_count, 0);
  const totalPaid = filteredBatches.reduce((s, b) => s + b.total_paid_vnd, 0);
  const totalTransit = filteredBatches.reduce((s, b) => s + b.total_transit_shipping_vnd, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t.batches.title}
        subtitle={t.batches.subtitle}
        actions={
          <>
            <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("batches")}
                className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-all ${
                  viewMode === "batches"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <List className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Batches" : "Danh sách đợt"}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("overview")}
                className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-all ${
                  viewMode === "overview"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <TableProperties className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Overview" : "Bảng tổng hợp"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateBatch(true)}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.batches.createBatch}</span>
            </button>
          </>
        }
      />

      <StatsStrip
        columns={4}
        items={[
          { label: t.batches.visibleCount, value: filteredBatches.length },
          { label: t.batches.totalOrders, value: totalOrders },
          { label: t.batches.totalGoods, value: formatVnd(totalPaid) },
          { label: t.batches.totalTransit, value: formatVnd(totalTransit) },
        ]}
      />

      <Modal
        open={showCreateBatch}
        onClose={() => setShowCreateBatch(false)}
        size="lg"
        title={t.batches.createBatch}
      >
        <form onSubmit={handleCreateBatch}>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">{t.batches.batchCodeReq}</span>
              <input className={inputClass} placeholder="ĐỢT 7" value={bCode} onChange={(e) => setBCode(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">{t.batches.subBatch}</span>
              <input className={inputClass} placeholder="7-1" value={bSubBatch} onChange={(e) => setBSubBatch(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">{t.batches.platform}</span>
              <Select value={bPlatform} onChange={(e) => setBPlatform(e.target.value)}>
                <option value="taobao">Taobao</option>
                <option value="1688">1688</option>
                <option value="other">{t.status.platformOther}</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">{t.batches.orderedAt}</span>
              <DateTimePicker value={bOrderedAt} onChange={setBOrderedAt} />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">{t.batches.receivedAt}</span>
              <DateTimePicker value={bReceivedAt} onChange={setBReceivedAt} />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">{t.batches.description}</span>
              <input className={inputClass} placeholder={t.batches.descPlaceholder} value={bDesc} onChange={(e) => setBDesc(e.target.value)} />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2 border-t border-border/80 pt-4">
            <button
              type="button"
              onClick={() => setShowCreateBatch(false)}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {t.batches.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
            >
              {t.batches.saveBatch}
            </button>
          </div>
        </form>
      </Modal>

      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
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
                className={`inline-flex h-full items-center rounded-lg px-3 text-xs font-medium transition-all ${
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

        <TableLayoutPicker
          layout={viewMode === "overview" ? overviewLayout : listLayout}
        />
      </div>

      {loading ? (
        <TableSkeleton rows={5} columns={6} />
      ) : filteredBatches.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" strokeWidth={1.6} />}
          title={t.batches.emptyTitle}
          description={t.batches.emptyDesc}
          action={
            <button
              type="button"
              onClick={() => setShowCreateBatch(true)}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.batches.createBatch}</span>
            </button>
          }
        />
      ) : viewMode === "overview" ? (
        <div className="atelier-sheet max-h-[calc(100vh-290px)] overflow-auto rounded-2xl border border-border/90 bg-surface">
          <table
            style={{ width: `${overviewLayout.totalWidth}px`, minWidth: "100%" }}
            className="atelier-table table-fixed"
          >
            <TableColGroup layout={overviewLayout} />
            <thead className="sticky top-0 z-10 bg-surface">
              <tr className="border-b border-border text-xs font-medium text-muted">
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
        <div className="atelier-sheet max-h-[calc(100vh-290px)] overflow-auto rounded-2xl border border-border/90 bg-surface">
          <table
            style={{ width: `${listLayout.totalWidth}px`, minWidth: "100%" }}
            className="atelier-table table-fixed"
          >
            <TableColGroup layout={listLayout} />
            <thead className="sticky top-0 z-10 bg-surface">
              <tr className="border-b border-border text-xs font-medium text-muted">
                {listLayout.visibleColumns.map((col) => (
                  <ResizableTh
                    key={col.key}
                    column={col}
                    layout={listLayout}
                    draggingKey={dragCol}
                    onDragKeyChange={setDragCol}
                    sortable={col.key !== "wait"}
                    sort={listSort}
                    onSort={toggleListSort}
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
