import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Check,
  Copy,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  Truck,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { StatusDot } from "@/components/ui/StatusDot";
import { TableLayoutPicker } from "@/components/ui/TableControls";
import { cn } from "@/lib/cn";
import {
  extractErrorMessage,
  formatBpsPercent,
  formatCnyFromFen,
  formatKgFromGrams,
  formatVnd,
  parseCnyToFen,
  parseVnd,
} from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import {
  evaluateExcelRow,
  ExcelFormulaKey,
  ExcelFormulaOverrides,
  ExcelRowEvalContext,
  getFormulaExpr,
  loadExcelFormulas,
} from "@/features/calculator/batchExcelFormulas";
import { listProducts, ProductWithVariants } from "@/features/products/api";
import {
  ProductPickerPopover,
  ProductPickerSelection,
} from "@/features/products/ProductPickerPopover";
import {
  getOrderDetail,
  PurchaseOrder,
  PurchaseOrderDetail,
  PurchaseOrderItemView,
  replaceOrderDiscounts,
  updateOrderItem,
  updatePurchaseOrder,
} from "@/features/purchase-orders/api";
import { BatchDetail } from "./api";

interface BatchExcelViewProps {
  batchDetail: BatchDetail;
  orders: PurchaseOrder[];
  refreshKey: number;
  onSelectOrder: (orderId: number) => void;
  onDataChanged?: () => void;
  onOpenCalculator?: (formulaKey: ExcelFormulaKey | null) => void;
}

type CellKey = string;
type StatusFilter = "all" | "received" | "pending" | "cancelled";
type SortKey = "default" | "product" | "paid" | "qty" | "shop" | "unit_cost";

interface ExcelColMeta extends TableColumnSpec {
  groupId?: string;
  groupLabelVi?: string;
  groupLabelEn?: string;
  subLabelVi?: string;
  subLabelEn?: string;
  sortKey?: SortKey;
  formulaKey?: ExcelFormulaKey;
  pinned?: "first" | "second";
}

function formatWaitDuration(
  orderedAt: string | null,
  receivedAt: string | null,
  lang: string
): string {
  if (!orderedAt || !receivedAt) return "—";
  const t1 = Date.parse(orderedAt.replace(" ", "T"));
  const t2 = Date.parse(receivedAt.replace(" ", "T"));
  if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 < t1) return "—";
  const totalSec = Math.floor((t2 - t1) / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return lang === "en"
    ? `${days}d ${pad(hrs)}:${pad(mins)}:${pad(secs)}`
    : `${days} ngày ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return "—";
  const m = iso.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/
  );
  if (!m) return iso;
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

function fenToEditString(fen: number): string {
  if (!fen) return "0";
  return (fen / 100).toFixed(2).replace(/\.00$/, "");
}

function formatCnyValue(cny: number): string {
  return formatCnyFromFen(Math.round(cny * 100));
}

function orderStatusTone(
  status: string
): "success" | "warning" | "danger" | "neutral" {
  if (status === "received") return "success";
  if (status === "cancelled") return "danger";
  if (status === "ordered" || status === "shipping") return "warning";
  return "neutral";
}

interface EditableCellProps {
  cellKey: CellKey;
  activeKey: CellKey | null;
  draft: string;
  onStartEdit: (key: CellKey, initialValue: string) => void;
  onChangeDraft: (next: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  initialValue: string;
  display: React.ReactNode;
  align?: "left" | "right" | "center";
  mono?: boolean;
  rowSpan?: number;
  groupEnd?: boolean;
  className?: string;
  title?: string;
}

function EditableCell({
  cellKey,
  activeKey,
  draft,
  onStartEdit,
  onChangeDraft,
  onCommit,
  onCancel,
  initialValue,
  display,
  align = "right",
  mono = false,
  rowSpan,
  groupEnd = false,
  className = "",
  title,
}: EditableCellProps) {
  const isEditing = activeKey === cellKey;
  const alignCls =
    align === "right"
      ? "text-right"
      : align === "center"
        ? "text-center"
        : "text-left";

  return (
    <td
      rowSpan={rowSpan}
      title={isEditing ? undefined : title}
      onClick={() => {
        if (!isEditing) onStartEdit(cellKey, initialValue);
      }}
      className={cn(
        "overflow-hidden border-b border-r bg-surface align-middle text-[13px] whitespace-nowrap transition-colors",
        groupEnd
          ? "border-b-border/70 border-r-border-strong/80"
          : "border-b-border/70 border-r-border/55",
        isEditing
          ? "excel-editing-cell p-0 ring-2 ring-inset ring-accent"
          : "cursor-text px-3 py-[0.72rem] hover:bg-accent-soft/45",
        alignCls,
        mono && "font-mono",
        className
      )}
    >
      {isEditing ? (
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => onChangeDraft(e.target.value)}
          onBlur={onCommit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onCommit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
            }
          }}
          className={cn(
            "excel-inline-input h-9 w-full min-w-0 bg-transparent px-3 text-[13px] tabular-nums text-foreground outline-none",
            alignCls,
            mono && "font-mono"
          )}
        />
      ) : (
        display
      )}
    </td>
  );
}

export function BatchExcelView({
  batchDetail,
  orders,
  refreshKey,
  onSelectOrder,
  onDataChanged,
  onOpenCalculator,
}: BatchExcelViewProps) {
  const { lang } = useI18n();
  const [details, setDetails] = useState<PurchaseOrderDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  // Table features: Search, Filter, Sort, Drag-Reorder & Resize
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [dragCol, setDragCol] = useState<string | null>(null);

  // Formula overrides managed centrally by the Calculator module
  const [formulaOverrides] = useState<ExcelFormulaOverrides>(loadExcelFormulas);

  // Inline cell editing state
  const [activeKey, setActiveKey] = useState<CellKey | null>(null);
  const [draft, setDraft] = useState("");
  const saverRef = useRef<{
    initial: string;
    fn: (val: string) => Promise<void>;
  } | null>(null);

  // Catalog products for safe ProductPickerPopover reassignment (avoids typos/duplicates)
  const [catalogProducts, setCatalogProducts] = useState<ProductWithVariants[]>([]);
  const [productPicker, setProductPicker] = useState<{
    item: PurchaseOrderItemView;
    rect: DOMRect;
  } | null>(null);

  const loadCatalogProducts = useCallback(async () => {
    try {
      const list = await listProducts("");
      setCatalogProducts(list);
    } catch {
      // non-fatal; picker still allows typing a new name
    }
  }, []);

  useEffect(() => {
    void loadCatalogProducts();
  }, [loadCatalogProducts, refreshKey]);

  // Canonical 26 Excel columns with full resize/reorder/hide support via useTableLayout
  const excelColumns: ExcelColMeta[] = useMemo(
    () => [
      {
        key: "stt",
        label: "STT",
        defaultWidth: 68,
        minWidth: 58,
        maxWidth: 110,
        align: "center",
        locked: true,
        pinned: "first",
        sortKey: "default",
      },
      {
        key: "product",
        label: lang === "en" ? "Product" : "Tên SP",
        defaultWidth: 215,
        minWidth: 140,
        maxWidth: 420,
        align: "left",
        locked: true,
        pinned: "second",
        sortKey: "product",
      },
      {
        key: "order_code",
        label: lang === "en" ? "Shop order code" : "Mã đơn 1 shop",
        defaultWidth: 165,
        minWidth: 110,
        align: "left",
      },
      {
        key: "paid_vnd",
        label: lang === "en" ? "Payment · Goods only" : "Tiền TT · Chỉ tiền hàng",
        groupId: "payment",
        groupLabelVi: "Tiền thanh toán",
        groupLabelEn: "Payment (VND)",
        subLabelVi: "Chỉ tiền hàng",
        subLabelEn: "Goods only",
        defaultWidth: 118,
        minWidth: 92,
        align: "right",
        sortKey: "paid",
      },
      {
        key: "total_with_transit",
        label: lang === "en" ? "Payment · + Transit" : "Tiền TT · Cộng trung chuyển",
        groupId: "payment",
        groupLabelVi: "Tiền thanh toán",
        groupLabelEn: "Payment (VND)",
        subLabelVi: "Cộng trung chuyển",
        subLabelEn: "+ Transit",
        defaultWidth: 122,
        minWidth: 96,
        align: "right",
        formulaKey: "total_with_transit_vnd",
      },
      {
        key: "order_net_cny",
        label: lang === "en" ? "Order net · Orig (¥)" : "Đơn hàng · Gốc (¥)",
        groupId: "order_net",
        groupLabelVi: "Đơn hàng (sau giảm k phí TT)",
        groupLabelEn: "Order net (excl. FX)",
        subLabelVi: "Gốc (¥)",
        subLabelEn: "Orig (¥)",
        defaultWidth: 92,
        minWidth: 74,
        align: "right",
        formulaKey: "order_net_cny",
      },
      {
        key: "order_net_vnd",
        label: lang === "en" ? "Order net · Conv (₫)" : "Đơn hàng · Quy đổi (₫)",
        groupId: "order_net",
        groupLabelVi: "Đơn hàng (sau giảm k phí TT)",
        groupLabelEn: "Order net (excl. FX)",
        subLabelVi: "Quy đổi",
        subLabelEn: "Conv (₫)",
        defaultWidth: 112,
        minWidth: 88,
        align: "right",
        formulaKey: "order_net_vnd",
      },
      {
        key: "rate_base",
        label: lang === "en" ? "FX rate · Excl. fee" : "Tỷ giá · K tính phí CĐ",
        groupId: "fx_rate",
        groupLabelVi: "Tỷ giá",
        groupLabelEn: "Exchange rate",
        subLabelVi: "K tính phí CĐ",
        subLabelEn: "Excl. FX",
        defaultWidth: 102,
        minWidth: 82,
        align: "right",
        formulaKey: "rate_base_vnd",
      },
      {
        key: "rate_eff",
        label: lang === "en" ? "FX rate · Effective" : "Tỷ giá · Tiền thực trả",
        groupId: "fx_rate",
        groupLabelVi: "Tỷ giá",
        groupLabelEn: "Exchange rate",
        subLabelVi: "Tiền thực trả",
        subLabelEn: "Effective",
        defaultWidth: 104,
        minWidth: 82,
        align: "right",
        formulaKey: "rate_effective_vnd",
      },
      {
        key: "item_gross_cny",
        label: lang === "en" ? "Item · List (¥)" : "Giá quần áo · Gốc (¥)",
        groupId: "item_price",
        groupLabelVi: "Giá quần áo (tỷ giá k CĐ)",
        groupLabelEn: "Item price (base rate)",
        subLabelVi: "Gốc (¥)",
        subLabelEn: "List (¥)",
        defaultWidth: 92,
        minWidth: 74,
        align: "right",
      },
      {
        key: "item_gross_vnd",
        label: lang === "en" ? "Item · List (₫)" : "Giá quần áo · Gốc QĐ (₫)",
        groupId: "item_price",
        groupLabelVi: "Giá quần áo (tỷ giá k CĐ)",
        groupLabelEn: "Item price (base rate)",
        subLabelVi: "Quy đổi",
        subLabelEn: "Conv (₫)",
        defaultWidth: 112,
        minWidth: 86,
        align: "right",
        formulaKey: "item_gross_vnd",
      },
      {
        key: "item_disc_cny",
        label: lang === "en" ? "Item · After disc (¥)" : "Giá quần áo · Sau giảm (¥)",
        groupId: "item_price",
        groupLabelVi: "Giá quần áo (tỷ giá k CĐ)",
        groupLabelEn: "Item price (base rate)",
        subLabelVi: "Sau giảm (¥)",
        subLabelEn: "After disc",
        defaultWidth: 98,
        minWidth: 78,
        align: "right",
      },
      {
        key: "item_disc_vnd",
        label: lang === "en" ? "Item · After disc (₫)" : "Giá quần áo · Sau giảm QĐ (₫)",
        groupId: "item_price",
        groupLabelVi: "Giá quần áo (tỷ giá k CĐ)",
        groupLabelEn: "Item price (base rate)",
        subLabelVi: "Quy đổi",
        subLabelEn: "Conv (₫)",
        defaultWidth: 112,
        minWidth: 86,
        align: "right",
        formulaKey: "item_disc_vnd",
      },
      {
        key: "disc_ship",
        label: lang === "en" ? "Discount · Ship (¥)" : "Giảm giá · Ship (¥)",
        groupId: "discounts",
        groupLabelVi: "Giảm giá",
        groupLabelEn: "Discounts",
        subLabelVi: "Ship (¥)",
        subLabelEn: "Ship (¥)",
        defaultWidth: 86,
        minWidth: 72,
        align: "right",
      },
      {
        key: "disc_voucher",
        label: lang === "en" ? "Discount · Voucher (¥)" : "Giảm giá · Voucher (¥)",
        groupId: "discounts",
        groupLabelVi: "Giảm giá",
        groupLabelEn: "Discounts",
        subLabelVi: "Voucher (¥)",
        subLabelEn: "Voucher (¥)",
        defaultWidth: 94,
        minWidth: 76,
        align: "right",
      },
      {
        key: "dom_ship",
        label: lang === "en" ? "Ship · Domestic (¥)" : "Chi phí · Ship nội địa (¥)",
        groupId: "shipping",
        groupLabelVi: "Tiền ship + chi phí khác",
        groupLabelEn: "Shipping & FX fee",
        subLabelVi: "Ship nội địa",
        subLabelEn: "Domestic",
        defaultWidth: 96,
        minWidth: 78,
        align: "right",
      },
      {
        key: "transit_ship_cny",
        label: lang === "en" ? "Ship · Transit (¥)" : "Chi phí · Ship TC (¥)",
        groupId: "shipping",
        groupLabelVi: "Tiền ship + chi phí khác",
        groupLabelEn: "Shipping & FX fee",
        subLabelVi: "Ship TC (¥)",
        subLabelEn: "Transit (¥)",
        defaultWidth: 96,
        minWidth: 78,
        align: "right",
      },
      {
        key: "transit_ship_vnd",
        label: lang === "en" ? "Ship · Transit (₫)" : "Chi phí · Ship TC (₫)",
        groupId: "shipping",
        groupLabelVi: "Tiền ship + chi phí khác",
        groupLabelEn: "Shipping & FX fee",
        subLabelVi: "Ship TC (₫)",
        subLabelEn: "Transit (₫)",
        defaultWidth: 106,
        minWidth: 84,
        align: "right",
      },
      {
        key: "fx_fee",
        label: lang === "en" ? "FX payment fee (₫)" : "Phí thanh toán (₫)",
        groupId: "shipping",
        groupLabelVi: "Tiền ship + chi phí khác",
        groupLabelEn: "Shipping & FX fee",
        subLabelVi: "Phí TT (₫)",
        subLabelEn: "FX fee",
        defaultWidth: 102,
        minWidth: 82,
        align: "right",
      },
      {
        key: "color",
        label: lang === "en" ? "Color" : "Màu",
        defaultWidth: 120,
        minWidth: 84,
        align: "left",
      },
      {
        key: "size",
        label: "Size",
        defaultWidth: 86,
        minWidth: 64,
        align: "center",
      },
      {
        key: "qty",
        label: lang === "en" ? "Qty" : "SL",
        defaultWidth: 66,
        minWidth: 56,
        maxWidth: 110,
        align: "center",
        sortKey: "qty",
      },
      {
        key: "shop_name",
        label: lang === "en" ? "Shop" : "Tên shop",
        defaultWidth: 132,
        minWidth: 90,
        align: "left",
        sortKey: "shop",
      },
      {
        key: "seller_note",
        label: lang === "en" ? "Seller note" : "Note người bán",
        defaultWidth: 195,
        minWidth: 110,
        align: "left",
      },
      {
        key: "unit_cost_orig",
        label: lang === "en" ? "Unit cost · Base (₫)" : "Giá vốn · Gốc (₫)",
        groupId: "unit_cost",
        groupLabelVi: "Giá vốn mỗi SP",
        groupLabelEn: "Unit cost / item",
        subLabelVi: "Gốc (₫)",
        subLabelEn: "Base (₫)",
        defaultWidth: 108,
        minWidth: 84,
        align: "right",
        formulaKey: "unit_cost_orig_vnd",
      },
      {
        key: "unit_cost_net",
        label: lang === "en" ? "Unit cost · Actual (₫)" : "Giá vốn · Giảm/Thực (₫)",
        groupId: "unit_cost",
        groupLabelVi: "Giá vốn mỗi SP",
        groupLabelEn: "Unit cost / item",
        subLabelVi: "Giảm / Thực",
        subLabelEn: "Actual",
        defaultWidth: 112,
        minWidth: 88,
        align: "right",
        sortKey: "unit_cost",
        formulaKey: "unit_cost_net_vnd",
      },
    ],
    [lang]
  );

  const metaByKey = useMemo(() => {
    const map = new Map<string, ExcelColMeta>();
    for (const c of excelColumns) map.set(c.key, c);
    return map;
  }, [excelColumns]);

  const excelLayout = useTableLayout("batch_excel_v1", excelColumns);

  // Guarantee pinned STT + Product always sit cleanly at index 0 & 1 so sticky left offsets are exact
  const orderedVisibleCols = useMemo(() => {
    const stt = excelLayout.visibleColumns.find((c) => c.key === "stt");
    const prod = excelLayout.visibleColumns.find((c) => c.key === "product");
    const rest = excelLayout.visibleColumns.filter(
      (c) => c.key !== "stt" && c.key !== "product"
    );
    return [stt, prod, ...rest]
      .filter((c): c is TableColumnSpec => Boolean(c))
      .map((c) => metaByKey.get(c.key)!)
      .filter(Boolean);
  }, [excelLayout.visibleColumns, metaByKey]);

  const sttWidth = excelLayout.widths.stt ?? 68;
  const prodWidth = excelLayout.widths.product ?? 215;

  // Compute dynamic contiguous group headers from orderedVisibleCols
  const headerRuns = useMemo(() => {
    type Run =
      | { kind: "single"; col: ExcelColMeta }
      | {
          kind: "group";
          groupId: string;
          label: string;
          cols: ExcelColMeta[];
        };
    const runs: Run[] = [];
    for (const col of orderedVisibleCols) {
      if (!col.groupId) {
        runs.push({ kind: "single", col });
      } else {
        const last = runs[runs.length - 1];
        if (last && last.kind === "group" && last.groupId === col.groupId) {
          last.cols.push(col);
        } else {
          runs.push({
            kind: "group",
            groupId: col.groupId,
            label:
              lang === "en"
                ? col.groupLabelEn ?? col.groupLabelVi ?? ""
                : col.groupLabelVi ?? "",
            cols: [col],
          });
        }
      }
    }
    return runs;
  }, [orderedVisibleCols, lang]);

  // Set of column keys that sit at the right edge of a logical group (for slightly crisper divider)
  const groupEndKeys = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < orderedVisibleCols.length - 1; i++) {
      const cur = orderedVisibleCols[i];
      const next = orderedVisibleCols[i + 1];
      if (cur.groupId !== next.groupId || (!cur.groupId && !next.groupId)) {
        if (
          cur.key === "product" ||
          cur.key === "order_code" ||
          cur.key === "qty" ||
          cur.key === "seller_note" ||
          (cur.groupId && cur.groupId !== next.groupId)
        ) {
          set.add(cur.key);
        }
      }
    }
    return set;
  }, [orderedVisibleCols]);

  useEffect(() => {
    if (!expanded) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !activeKey) {
        e.preventDefault();
        setExpanded(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, activeKey]);

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      if (orders.length === 0) {
        setDetails([]);
        setLoading(false);
        return;
      }
      setLoading((prev) => (details.length === 0 ? true : prev));
      try {
        const list = await Promise.all(
          orders.map((o) => getOrderDetail(o.id))
        );
        if (!cancelled) setDetails(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadAll();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, refreshKey]);

  function openFormulaEditor(focusKey: ExcelFormulaKey | null = null) {
    setExpanded(false);
    onOpenCalculator?.(focusKey);
  }

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      if (sortDir === "asc") setSortDir("desc");
      else {
        setSortKey("default");
        setSortDir("asc");
      }
    } else {
      setSortKey(nextKey);
      setSortDir(
        nextKey === "paid" || nextKey === "qty" || nextKey === "unit_cost"
          ? "desc"
          : "asc"
      );
    }
  }

  function startResize(e: React.MouseEvent, colKey: string) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = excelLayout.widths[colKey] ?? 100;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function onMove(ev: MouseEvent) {
      excelLayout.setWidth(colKey, startWidth + (ev.clientX - startX));
    }
    function onUp() {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  const replaceOrderDetailInState = useCallback(
    (updated: PurchaseOrderDetail) => {
      setDetails((prev) =>
        prev.map((d) => (d.order.id === updated.order.id ? updated : d))
      );
      setSavedFlash(true);
      window.setTimeout(() => setSavedFlash(false), 1400);
      onDataChanged?.();
    },
    [onDataChanged]
  );

  const commitOrderField = useCallback(
    async (
      d: PurchaseOrderDetail,
      field:
        | "shop_order_code"
        | "paid_vnd"
        | "domestic_shipping_cny_fen"
        | "transit_shipping_cny_fen"
        | "transit_shipping_vnd"
        | "payment_fee_vnd"
        | "shop_name"
        | "seller_note",
      raw: string
    ) => {
      const o = d.order;
      const trimmed = raw.trim();
      const input = {
        batch_id: o.batch_id,
        tracking_code_id: o.tracking_code_id,
        shop_order_code:
          field === "shop_order_code" ? trimmed || null : o.shop_order_code,
        shop_name: field === "shop_name" ? trimmed || null : o.shop_name,
        status: o.status,
        paid_vnd:
          field === "paid_vnd" ? Math.max(0, parseVnd(trimmed)) : o.paid_vnd,
        payment_fee_vnd:
          field === "payment_fee_vnd"
            ? Math.max(0, parseVnd(trimmed))
            : o.payment_fee_vnd,
        domestic_shipping_cny_fen:
          field === "domestic_shipping_cny_fen"
            ? Math.max(0, parseCnyToFen(trimmed))
            : o.domestic_shipping_cny_fen,
        transit_shipping_cny_fen:
          field === "transit_shipping_cny_fen"
            ? Math.max(0, parseCnyToFen(trimmed))
            : o.transit_shipping_cny_fen,
        transit_shipping_vnd:
          field === "transit_shipping_vnd"
            ? Math.max(0, parseVnd(trimmed))
            : o.transit_shipping_vnd,
        weight_g: o.weight_g,
        actual_weight_g: o.actual_weight_g,
        dimensions_cm: o.dimensions_cm,
        seller_note: field === "seller_note" ? trimmed || null : o.seller_note,
      };
      setSaving(true);
      setError(null);
      try {
        const updated = await updatePurchaseOrder(o.id, input);
        replaceOrderDetailInState(updated);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setSaving(false);
      }
    },
    [replaceOrderDetailInState]
  );

  const commitOrderDiscount = useCallback(
    async (d: PurchaseOrderDetail, kind: "ship" | "voucher", raw: string) => {
      const nextFen = Math.max(0, parseCnyToFen(raw.trim()));
      const kept = d.discounts.filter((x) => {
        const t = x.discount_type.toLowerCase();
        const isShip = t === "ship" || t === "shipping";
        return kind === "ship" ? !isShip : isShip;
      });
      const payload = kept.map((x) => ({
        discount_type: x.discount_type,
        amount_cny_fen: x.amount_cny_fen,
        note: x.note,
      }));
      if (nextFen > 0) {
        payload.push({
          discount_type: kind,
          amount_cny_fen: nextFen,
          note: null,
        });
      }
      setSaving(true);
      setError(null);
      try {
        const updated = await replaceOrderDiscounts(d.order.id, payload);
        replaceOrderDetailInState(updated);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setSaving(false);
      }
    },
    [replaceOrderDetailInState]
  );

  const commitItemField = useCallback(
    async (
      _orderId: number,
      item: PurchaseOrderItemView,
      field:
        | "gross_line"
        | "disc_line"
        | "qty"
        | "quality_note"
        | "color"
        | "size",
      raw: string
    ) => {
      const trimmed = raw.trim();
      setSaving(true);
      setError(null);
      try {
        const qty = Math.max(1, item.qty);
        // Reassigns only this order row's variant (never mutates shared SKUs across other batches)
        const input =
          field === "color"
            ? { color: trimmed }
            : field === "size"
              ? { size: trimmed || "Freesize" }
              : field === "gross_line"
                ? {
                    unit_price_cny_fen: Math.max(
                      0,
                      Math.round(parseCnyToFen(trimmed) / qty)
                    ),
                  }
                : field === "disc_line"
                  ? {
                      unit_discounted_cny_fen: Math.max(
                        0,
                        Math.round(parseCnyToFen(trimmed) / qty)
                      ),
                    }
                  : field === "qty"
                    ? { qty: Math.max(1, Math.round(Number(trimmed) || 1)) }
                    : { quality_note: trimmed || null };
        const updated = await updateOrderItem(item.id, input);
        replaceOrderDetailInState(updated);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setSaving(false);
      }
    },
    [replaceOrderDetailInState]
  );

  const handlePickProduct = useCallback(
    async (selection: ProductPickerSelection) => {
      if (!productPicker) return;
      const targetItem = productPicker.item;
      setProductPicker(null);
      if (
        selection.kind === "existing" &&
        selection.productId === targetItem.product_id
      ) {
        return;
      }
      setSaving(true);
      setError(null);
      try {
        const updated = await updateOrderItem(
          targetItem.id,
          selection.kind === "existing"
            ? { product_id: selection.productId }
            : { product_name: selection.name }
        );
        replaceOrderDetailInState(updated);
        if (selection.kind === "create") {
          void loadCatalogProducts();
        }
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setSaving(false);
      }
    },
    [productPicker, replaceOrderDetailInState, loadCatalogProducts]
  );

  function beginEdit(
    key: CellKey,
    initialValue: string,
    onSave: (val: string) => Promise<void>
  ) {
    setActiveKey(key);
    setDraft(initialValue);
    saverRef.current = { initial: initialValue, fn: onSave };
  }

  function commitCurrent() {
    const saver = saverRef.current;
    const currentDraft = draft;
    setActiveKey(null);
    saverRef.current = null;
    if (!saver || currentDraft.trim() === saver.initial.trim()) return;
    void saver.fn(currentDraft);
  }

  function cancelEdit() {
    setActiveKey(null);
    saverRef.current = null;
  }

  const trackingById = useMemo(() => {
    const map = new Map<number, { code: string; sub: string | null }>();
    for (const tc of batchDetail.tracking_codes) {
      map.set(tc.id, { code: tc.tracking_code, sub: tc.sub_batch });
    }
    return map;
  }, [batchDetail.tracking_codes]);

  // Filter + Sort orders
  const visibleDetails = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = details.filter((d) => {
      if (statusFilter === "received" && d.order.status !== "received") {
        return false;
      }
      if (
        statusFilter === "pending" &&
        (d.order.status === "received" || d.order.status === "cancelled")
      ) {
        return false;
      }
      if (statusFilter === "cancelled" && d.order.status !== "cancelled") {
        return false;
      }
      if (!q) return true;
      if ((d.order.shop_name ?? "").toLowerCase().includes(q)) return true;
      if ((d.order.shop_order_code ?? "").toLowerCase().includes(q)) return true;
      if ((d.order.seller_note ?? "").toLowerCase().includes(q)) return true;
      return d.items.some(
        (it) =>
          it.product_name.toLowerCase().includes(q) ||
          it.color.toLowerCase().includes(q) ||
          it.size.toLowerCase().includes(q)
      );
    });

    if (sortKey === "default") return list;
    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case "product": {
          const pa = a.items[0]?.product_name ?? "";
          const pb = b.items[0]?.product_name ?? "";
          return pa.localeCompare(pb) * mult;
        }
        case "paid":
          return (a.order.paid_vnd - b.order.paid_vnd) * mult;
        case "qty": {
          const qa = a.items.reduce((s, i) => s + i.qty, 0);
          const qb = b.items.reduce((s, i) => s + i.qty, 0);
          return (qa - qb) * mult;
        }
        case "shop":
          return (
            (a.order.shop_name ?? "").localeCompare(b.order.shop_name ?? "") *
            mult
          );
        case "unit_cost": {
          const ca = a.items[0]?.allocated_cost_vnd_net ?? 0;
          const cb = b.items[0]?.allocated_cost_vnd_net ?? 0;
          return (ca - cb) * mult;
        }
        default:
          return 0;
      }
    });
  }, [details, search, statusFilter, sortKey, sortDir]);

  const statusCounts = useMemo(() => {
    let received = 0;
    let pending = 0;
    let cancelled = 0;
    for (const d of details) {
      if (d.order.status === "received") received += 1;
      else if (d.order.status === "cancelled") cancelled += 1;
      else pending += 1;
    }
    return { all: details.length, received, pending, cancelled };
  }, [details]);

  // Helper to build evaluation context for any order + item
  const buildEvalCtx = useCallback(
    (
      d: PurchaseOrderDetail,
      item: PurchaseOrderItemView | null
    ): {
      ctx: ExcelRowEvalContext;
      shipDiscFen: number;
      voucherDiscFen: number;
      lineGrossFen: number;
      lineDiscFen: number;
    } => {
      const { order, discounts, items, pricing } = d;
      const shipDiscFen = discounts
        .filter((x) => {
          const t = x.discount_type.toLowerCase();
          return t === "ship" || t === "shipping";
        })
        .reduce((s, x) => s + x.amount_cny_fen, 0);
      const voucherDiscFen = discounts
        .filter((x) => {
          const t = x.discount_type.toLowerCase();
          return t !== "ship" && t !== "shipping";
        })
        .reduce((s, x) => s + x.amount_cny_fen, 0);
      const orderQty = Math.max(
        1,
        items.reduce((s, i) => s + i.qty, 0)
      );
      const lineGrossFen = item
        ? item.unit_price_cny_fen * item.qty
        : pricing.items_gross_cny_fen;
      const lineDiscFen = item
        ? item.unit_discounted_cny_fen * item.qty
        : pricing.items_discounted_cny_fen;

      return {
        shipDiscFen,
        voucherDiscFen,
        lineGrossFen,
        lineDiscFen,
        ctx: {
          paid_vnd: order.paid_vnd,
          fx_fee_vnd: order.payment_fee_vnd,
          transit_ship_vnd: order.transit_shipping_vnd,
          transit_ship_cny: order.transit_shipping_cny_fen / 100,
          dom_ship_cny: order.domestic_shipping_cny_fen / 100,
          ship_disc_cny: shipDiscFen / 100,
          voucher_cny: voucherDiscFen / 100,
          order_gross_cny: pricing.items_gross_cny_fen / 100,
          order_disc_cny: pricing.items_discounted_cny_fen / 100,
          order_net_cny_default: pricing.net_order_cny_fen / 100,
          item_gross_cny: lineGrossFen / 100,
          item_disc_cny: lineDiscFen / 100,
          qty: item ? item.qty : 0,
          order_qty: orderQty,
          unit_cost_orig_default: item?.allocated_cost_vnd_original ?? 0,
          unit_cost_net_default: item?.allocated_cost_vnd_net ?? 0,
        },
      };
    },
    []
  );

  // Reconciled Totals respecting custom formulas & active filter
  const totals = useMemo(() => {
    let paidVnd = 0;
    let totalWithTransitVnd = 0;
    let netOrderCny = 0;
    let netPaidVnd = 0;
    let grossCnyFen = 0;
    let grossVnd = 0;
    let discountedCnyFen = 0;
    let discountedVnd = 0;
    let shipDiscCnyFen = 0;
    let voucherDiscCnyFen = 0;
    let domesticShipCnyFen = 0;
    let transitShipCnyFen = 0;
    let transitShipVnd = 0;
    let paymentFeeVnd = 0;
    let totalQty = 0;
    let cancelledCount = 0;

    for (const d of visibleDetails) {
      if (d.order.status === "cancelled" && statusFilter !== "cancelled") {
        cancelledCount += 1;
        continue;
      }
      const orderItems = d.items.length > 0 ? d.items : [null];
      const firstEval = buildEvalCtx(d, orderItems[0]);
      const firstComputed = evaluateExcelRow(firstEval.ctx, formulaOverrides);

      paidVnd += d.order.paid_vnd;
      totalWithTransitVnd += firstComputed.total_with_transit_vnd;
      netOrderCny += firstComputed.order_net_cny;
      netPaidVnd += firstComputed.order_net_vnd;
      shipDiscCnyFen += firstEval.shipDiscFen;
      voucherDiscCnyFen += firstEval.voucherDiscFen;
      domesticShipCnyFen += d.order.domestic_shipping_cny_fen;
      transitShipCnyFen += d.order.transit_shipping_cny_fen;
      transitShipVnd += d.order.transit_shipping_vnd;
      paymentFeeVnd += d.order.payment_fee_vnd;

      for (const it of orderItems) {
        const ev = buildEvalCtx(d, it);
        const comp = evaluateExcelRow(ev.ctx, formulaOverrides);
        grossCnyFen += ev.lineGrossFen;
        discountedCnyFen += ev.lineDiscFen;
        grossVnd += comp.item_gross_vnd;
        discountedVnd += comp.item_disc_vnd;
        if (it) totalQty += it.qty;
      }
    }

    return {
      paidVnd,
      totalWithTransitVnd,
      netOrderCny,
      netPaidVnd,
      grossCnyFen,
      grossVnd,
      discountedCnyFen,
      discountedVnd,
      shipDiscCnyFen,
      voucherDiscCnyFen,
      domesticShipCnyFen,
      transitShipCnyFen,
      transitShipVnd,
      paymentFeeVnd,
      totalQty,
      cancelledCount,
    };
  }, [visibleDetails, statusFilter, buildEvalCtx, formulaOverrides]);

  async function handleCopyTsv() {
    const headerRow = orderedVisibleCols.map((c) => c.label);
    const rows: string[] = [headerRow.join("\t")];
    visibleDetails.forEach((d, idx) => {
      const rowItems = d.items.length > 0 ? d.items : [null];
      rowItems.forEach((item) => {
        const ev = buildEvalCtx(d, item);
        const comp = evaluateExcelRow(ev.ctx, formulaOverrides);
        const vals = orderedVisibleCols.map((c) => {
          switch (c.key) {
            case "stt":
              return String(idx + 1);
            case "product":
              return item?.product_name ?? "";
            case "order_code":
              return d.order.shop_order_code ?? "";
            case "paid_vnd":
              return String(d.order.paid_vnd);
            case "total_with_transit":
              return String(comp.total_with_transit_vnd);
            case "order_net_cny":
              return comp.order_net_cny.toFixed(2);
            case "order_net_vnd":
              return String(comp.order_net_vnd);
            case "rate_base":
              return String(comp.rate_base_vnd);
            case "rate_eff":
              return String(comp.rate_effective_vnd);
            case "item_gross_cny":
              return (ev.lineGrossFen / 100).toFixed(2);
            case "item_gross_vnd":
              return String(comp.item_gross_vnd);
            case "item_disc_cny":
              return (ev.lineDiscFen / 100).toFixed(2);
            case "item_disc_vnd":
              return String(comp.item_disc_vnd);
            case "disc_ship":
              return (ev.shipDiscFen / 100).toFixed(2);
            case "disc_voucher":
              return (ev.voucherDiscFen / 100).toFixed(2);
            case "dom_ship":
              return (d.order.domestic_shipping_cny_fen / 100).toFixed(2);
            case "transit_ship_cny":
              return (d.order.transit_shipping_cny_fen / 100).toFixed(2);
            case "transit_ship_vnd":
              return String(d.order.transit_shipping_vnd);
            case "fx_fee":
              return String(d.order.payment_fee_vnd);
            case "color":
              return item?.color ?? "";
            case "size":
              return item?.size ?? "";
            case "qty":
              return String(item?.qty ?? 0);
            case "shop_name":
              return d.order.shop_name ?? "";
            case "seller_note":
              return (d.order.seller_note ?? "").replace(/\s+/g, " ");
            case "unit_cost_orig":
              return String(comp.unit_cost_orig_vnd);
            case "unit_cost_net":
              return String(comp.unit_cost_net_vnd);
            default:
              return "";
          }
        });
        rows.push(vals.join("\t"));
      });
    });
    try {
      await navigator.clipboard.writeText(rows.join("\n"));
      setCopiedFlash(true);
      window.setTimeout(() => setCopiedFlash(false), 1800);
    } catch {
      // ignore
    }
  }

  const { batch, tracking_codes } = batchDetail;
  const waitDuration = formatWaitDuration(
    batch.ordered_at,
    batch.received_at,
    lang
  );
  const parcelsWithShipping = tracking_codes.filter(
    (tc) =>
      (tc.total_shipping_cny_fen ?? 0) > 0 ||
      (tc.total_shipping_vnd ?? 0) > 0 ||
      (tc.total_weight_g ?? 0) > 0
  );
  const hasCustomFormulas = Object.keys(formulaOverrides).length > 0;

  function renderSortIcon(key?: SortKey) {
    if (!key || sortKey !== key) return null;
    return sortDir === "asc" ? (
      <ArrowUp className="ml-1 inline h-3 w-3 shrink-0 text-accent" strokeWidth={2} />
    ) : (
      <ArrowDown className="ml-1 inline h-3 w-3 shrink-0 text-accent" strokeWidth={2} />
    );
  }

  function renderResizeHandle(colKey: string) {
    return (
      <span
        role="separator"
        aria-orientation="vertical"
        onMouseDown={(e) => startResize(e, colKey)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          excelLayout.resetWidth(colKey);
        }}
        onClick={(e) => e.stopPropagation()}
        title={
          lang === "en"
            ? "Drag to resize · Double-click to reset"
            : "Kéo để chỉnh độ rộng · Nháy đúp để đặt lại"
        }
        className="group/res absolute right-0 top-0 bottom-0 z-10 flex w-2 cursor-col-resize items-center justify-center"
      >
        <span className="h-3.5 w-[2px] rounded-full bg-transparent transition-colors group-hover/res:bg-accent" />
      </span>
    );
  }

  // Clickable formula cell renderer (opens Formula Editor focused on that column!)
  function renderFormulaTd(
    key: string,
    formulaKey: ExcelFormulaKey,
    content: React.ReactNode,
    opts?: { rowSpan?: number; groupEnd?: boolean; accent?: boolean; muted?: boolean }
  ) {
    const expr = getFormulaExpr(formulaKey, formulaOverrides);
    const isCustom = Boolean(formulaOverrides[formulaKey]);
    return (
      <td
        key={key}
        rowSpan={opts?.rowSpan}
        onClick={() => openFormulaEditor(formulaKey)}
        title={`${lang === "en" ? "Formula" : "Công thức"}: ${expr}\n${
          lang === "en"
            ? "Click to view or customize formula"
            : "Bấm để xem hoặc chỉnh sửa công thức"
        }`}
        className={`cursor-pointer overflow-hidden border-b border-r bg-surface-subtle/55 px-3 py-[0.72rem] text-right align-middle text-[13px] whitespace-nowrap tabular-nums transition-colors hover:bg-surface-hover ${
          opts?.groupEnd
            ? "border-b-border/70 border-r-border-strong/80"
            : "border-b-border/70 border-r-border/55"
        } ${
          opts?.accent
            ? "font-semibold text-accent"
            : opts?.muted
              ? "text-muted"
              : "text-subtle"
        }`}
      >
        <span className="inline-flex items-center justify-end gap-1">
          {isCustom && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
          )}
          <span>{content}</span>
        </span>
      </td>
    );
  }

  const spreadsheetContent = (isFull: boolean) => (
    <div className={isFull ? "space-y-3" : ""}>
      {/* Excel Rows 1–2 Parity: Shown in Full-Sheet Mode */}
      {isFull && (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/85 bg-border/60 text-xs sm:grid-cols-4 lg:grid-cols-7">
          <div className="bg-surface px-3 py-2.5 lg:col-span-2">
            <p className="text-[10.5px] font-medium text-muted">
              {lang === "en"
                ? "Master transit codes"
                : "Mã đơn tổng trung chuyển"}
            </p>
            <div className="mt-1 space-y-0.5 font-mono text-[11.5px] text-foreground">
              {tracking_codes.length > 0 ? (
                tracking_codes.map((tc) => (
                  <p key={tc.id} className="truncate">
                    {tc.tracking_code}
                    {tc.sub_batch ? (
                      <span className="ml-1.5 font-sans text-[10.5px] text-muted">
                        ({tc.sub_batch})
                      </span>
                    ) : null}
                  </p>
                ))
              ) : (
                <span className="font-sans text-muted">—</span>
              )}
            </div>
          </div>

          <div className="bg-surface px-3 py-2.5">
            <p className="text-[10.5px] font-medium text-muted">
              {lang === "en" ? "Batch" : "Đợt hàng"}
            </p>
            <p className="mt-1 font-display text-sm font-semibold text-foreground">
              {batch.batch_code}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">{batch.platform}</p>
          </div>

          <div className="bg-surface px-3 py-2.5">
            <p className="text-[10.5px] font-medium text-muted">
              {lang === "en" ? "Ordered at" : "Thời gian đặt"}
            </p>
            <p className="mt-1 tabular-nums text-foreground">
              {formatDateTimeShort(batch.ordered_at)}
            </p>
          </div>

          <div className="bg-surface px-3 py-2.5">
            <p className="text-[10.5px] font-medium text-muted">
              {lang === "en" ? "Received at" : "Thời gian nhận"}
            </p>
            <p className="mt-1 tabular-nums text-foreground">
              {formatDateTimeShort(batch.received_at)}
            </p>
          </div>

          <div className="bg-surface px-3 py-2.5">
            <p className="text-[10.5px] font-medium text-muted">
              {lang === "en" ? "Wait time" : "Thời gian chờ"}
            </p>
            <p className="mt-1 font-medium tabular-nums text-accent">
              {waitDuration}
            </p>
          </div>

          <div className="bg-surface px-3 py-2.5">
            <p className="text-[10.5px] font-medium text-muted">
              {lang === "en" ? "Description" : "Mô tả"}
            </p>
            <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-subtle">
              {batch.description || "—"}
            </p>
          </div>
        </div>
      )}

      {/* Single-Row Studio Table Toolbar: Search + Status Pills + Compact Icon/Tooltip Actions */}
      <div
        className={`flex flex-nowrap items-center justify-between gap-2 ${
          isFull
            ? "pb-1"
            : "border-b border-border/75 bg-surface-subtle/20 px-5 py-2.5"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-[140px] max-w-[230px] flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              strokeWidth={1.75}
            />
            <Input
              uiSize="sm"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={
                lang === "en"
                  ? "Search product, shop, order code"
                  : "Tìm sản phẩm, shop, mã đơn"
              }
              placeholder={
                lang === "en"
                  ? "Search product, shop, code..."
                  : "Tìm SP, shop, mã đơn, màu..."
              }
            />
          </div>

          <div className="inline-flex h-8 shrink-0 items-center rounded-xl border border-border/90 bg-surface-subtle/80 p-0.5 text-[11.5px]">
            {(
              [
                {
                  id: "all",
                  label:
                    lang === "en"
                      ? `All (${statusCounts.all})`
                      : `Tất cả (${statusCounts.all})`,
                },
                {
                  id: "received",
                  label:
                    lang === "en"
                      ? `Received (${statusCounts.received})`
                      : `Đã nhận (${statusCounts.received})`,
                },
                {
                  id: "pending",
                  label:
                    lang === "en"
                      ? `Pending (${statusCounts.pending})`
                      : `Chưa nhận (${statusCounts.pending})`,
                },
                ...(statusCounts.cancelled > 0
                  ? [
                      {
                        id: "cancelled" as const,
                        label:
                          lang === "en"
                            ? `Void (${statusCounts.cancelled})`
                            : `Huỷ (${statusCounts.cancelled})`,
                      },
                    ]
                  : []),
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`inline-flex h-full items-center whitespace-nowrap rounded-lg px-2.5 font-medium transition-colors ${
                  statusFilter === opt.id
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {saving ? (
            <span
              title={lang === "en" ? "Saving..." : "Đang lưu..."}
              className="inline-flex items-center gap-1 text-[11.5px] text-muted"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
              <span className={isFull ? "inline" : "hidden 2xl:inline"}>
                {lang === "en" ? "Saving..." : "Đang lưu..."}
              </span>
            </span>
          ) : savedFlash ? (
            <span
              title={lang === "en" ? "Saved" : "Đã lưu"}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-700 dark:text-emerald-400"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span className={isFull ? "inline" : "hidden 2xl:inline"}>
                {lang === "en" ? "Saved" : "Đã lưu"}
              </span>
            </span>
          ) : null}

          {/* Portal-rendered TableLayoutPicker (never clipped by overflow-hidden) */}
          <TableLayoutPicker
            layout={excelLayout}
            compact={isFull ? "never" : "responsive"}
          />

          {/* Open central Calculator module for batch formulas */}
          <button
            type="button"
            onClick={() => openFormulaEditor(null)}
            title={
              lang === "en"
                ? "Batch formulas (open Calculator module)"
                : "Công thức bảng nhập (mở module Tính toán)"
            }
            aria-label={lang === "en" ? "Formulas" : "Công thức"}
            className={`relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground ${
              isFull ? "px-2.5" : "w-8 px-0 2xl:w-auto 2xl:px-2.5"
            }`}
          >
            <Calculator
              className="h-3.5 w-3.5 shrink-0 text-accent"
              strokeWidth={1.75}
            />
            <span
              className={
                isFull ? "whitespace-nowrap" : "hidden whitespace-nowrap 2xl:inline"
              }
            >
              {lang === "en" ? "Formulas" : "Công thức"}
            </span>
            {hasCustomFormulas && (
              <span
                className={
                  isFull
                    ? "h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                    : "absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)] 2xl:static"
                }
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyTsv()}
            title={
              copiedFlash
                ? lang === "en"
                  ? "Copied to clipboard"
                  : "Đã sao chép bảng"
                : lang === "en"
                  ? "Copy table to paste into Excel / Google Sheets"
                  : "Sao chép bảng để dán vào Excel / Google Sheets"
            }
            aria-label={lang === "en" ? "Copy sheet" : "Sao chép bảng"}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground ${
              isFull ? "px-2.5" : "w-8 px-0 2xl:w-auto 2xl:px-2.5"
            }`}
          >
            {copiedFlash ? (
              <>
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                  strokeWidth={2}
                />
                <span
                  className={
                    isFull
                      ? "whitespace-nowrap text-emerald-700 dark:text-emerald-400"
                      : "hidden whitespace-nowrap text-emerald-700 dark:text-emerald-400 2xl:inline"
                  }
                >
                  {lang === "en" ? "Copied" : "Đã chép"}
                </span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span
                  className={
                    isFull
                      ? "whitespace-nowrap"
                      : "hidden whitespace-nowrap 2xl:inline"
                  }
                >
                  {lang === "en" ? "Copy" : "Sao chép"}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={
              isFull
                ? lang === "en"
                  ? "Exit full sheet"
                  : "Thu gọn bảng"
                : lang === "en"
                  ? "Expand full sheet"
                  : "Mở rộng toàn bảng"
            }
            aria-label={
              isFull
                ? lang === "en"
                  ? "Exit full sheet"
                  : "Thu gọn"
                : lang === "en"
                  ? "Expand full sheet"
                  : "Toàn bảng"
            }
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground ${
              isFull ? "px-2.5" : "w-8 px-0 2xl:w-auto 2xl:px-2.5"
            }`}
          >
            {isFull ? (
              <>
                <Minimize2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="whitespace-nowrap">
                  {lang === "en" ? "Exit full" : "Thu gọn"}
                </span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="hidden whitespace-nowrap 2xl:inline">
                  {lang === "en" ? "Expand" : "Toàn bảng"}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <p className="mx-5 mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {/* border-separate + solid opaque sticky cells = ZERO transparent bleed-through & ZERO gap! */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          <span>
            {lang === "en"
              ? "Loading batch spreadsheet..."
              : "Đang tải bảng chi tiết đợt hàng..."}
          </span>
        </div>
      ) : visibleDetails.length === 0 ? (
        <p className="py-10 text-center text-xs text-muted">
          {lang === "en"
            ? "No matching shop orders."
            : "Không có đơn hàng nào khớp bộ lọc hiện tại."}
        </p>
      ) : (
        <div
          className={`${
            isFull
              ? "max-h-[calc(92vh-240px)] rounded-xl border border-border/85"
              : "max-h-[calc(100vh-290px)]"
          } overflow-auto bg-surface`}
        >
          <table
            style={{ width: `${excelLayout.totalWidth}px`, minWidth: "100%" }}
            className="table-fixed border-separate border-spacing-0 text-[13px] leading-[1.45]"
          >
            <colgroup>
              {orderedVisibleCols.map((col) => (
                <col
                  key={col.key}
                  style={{ width: `${excelLayout.widths[col.key] ?? col.defaultWidth}px` }}
                />
              ))}
            </colgroup>

            <thead className="sticky top-0 z-30">
              {/* Row 1: Dynamic Contiguous Group Headers + Standalone Columns */}
              <tr>
                {headerRuns.map((run, rIdx) => {
                  if (run.kind === "group") {
                    const isLastGroup = rIdx === headerRuns.length - 1;
                    return (
                      <th
                        key={`grp-${run.groupId}-${rIdx}`}
                        colSpan={run.cols.length}
                        className={`border-b border-border/75 bg-surface-subtle px-3 py-2 text-center text-[11.5px] font-medium text-subtle whitespace-nowrap ${
                          isLastGroup
                            ? ""
                            : "border-r border-r-border-strong/80"
                        }`}
                      >
                        {run.label}
                      </th>
                    );
                  }

                  const col = run.col;
                  const isFirstPinned = col.pinned === "first";
                  const isSecondPinned = col.pinned === "second";
                  const isDraggable = !col.locked;
                  const isGroupEnd = groupEndKeys.has(col.key);
                  const alignCls =
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                        ? "text-center"
                        : "text-left";

                  return (
                    <th
                      key={col.key}
                      rowSpan={2}
                      draggable={isDraggable}
                      onDragStart={() => isDraggable && setDragCol(col.key)}
                      onDragOver={(e) => {
                        if (isDraggable && dragCol && dragCol !== col.key) {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (isDraggable && dragCol && dragCol !== col.key) {
                          excelLayout.reorderColumn(dragCol, col.key);
                        }
                        setDragCol(null);
                      }}
                      onDragEnd={() => setDragCol(null)}
                      onClick={() => col.sortKey && toggleSort(col.sortKey)}
                      style={
                        isFirstPinned
                          ? { left: 0 }
                          : isSecondPinned
                            ? { left: `${sttWidth}px` }
                            : undefined
                      }
                      className={`relative select-none border-b border-r bg-surface-subtle px-3 py-2.5 text-[11.5px] font-medium text-subtle whitespace-nowrap ${alignCls} ${
                        isGroupEnd
                          ? "border-b-border/80 border-r-border-strong/80"
                          : "border-b-border/80 border-r-border/55"
                      } ${
                        isFirstPinned || isSecondPinned
                          ? "sticky top-0 z-40"
                          : ""
                      } ${
                        isSecondPinned
                          ? "shadow-[3px_0_8px_-3px_rgba(0,0,0,0.12)]"
                          : ""
                      } ${col.sortKey ? "cursor-pointer hover:text-foreground" : isDraggable ? "cursor-grab" : ""}`}
                    >
                      <span className="inline-flex max-w-full items-center truncate">
                        {col.label}
                        {renderSortIcon(col.sortKey)}
                      </span>
                      {renderResizeHandle(col.key)}
                    </th>
                  );
                })}
              </tr>

              {/* Row 2: Sub-Headers for Grouped Columns */}
              <tr>
                {headerRuns.flatMap((run) => {
                  if (run.kind === "single") return [];
                  return run.cols.map((col) => {
                    const isGroupEnd = groupEndKeys.has(col.key);
                    const label =
                      lang === "en"
                        ? col.subLabelEn ?? col.label
                        : col.subLabelVi ?? col.label;
                    const alignCls =
                      col.align === "right"
                        ? "text-right"
                        : col.align === "center"
                          ? "text-center"
                          : "text-left";
                    return (
                      <th
                        key={`sub-${col.key}`}
                        draggable
                        onDragStart={() => setDragCol(col.key)}
                        onDragOver={(e) => {
                          if (dragCol && dragCol !== col.key) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragCol && dragCol !== col.key) {
                            excelLayout.reorderColumn(dragCol, col.key);
                          }
                          setDragCol(null);
                        }}
                        onDragEnd={() => setDragCol(null)}
                        onClick={() => col.sortKey && toggleSort(col.sortKey)}
                        className={`relative select-none border-b border-r bg-surface-subtle px-3 py-1.5 text-[11px] font-medium text-muted whitespace-nowrap ${alignCls} ${
                          isGroupEnd
                            ? "border-b-border/80 border-r-border-strong/80"
                            : "border-b-border/80 border-r-border/55"
                        } ${col.sortKey ? "cursor-pointer hover:text-foreground" : "cursor-grab"}`}
                      >
                        <span className="inline-flex max-w-full items-center truncate">
                          {col.formulaKey && (
                            <span className="mr-1 font-serif text-[10px] italic text-accent/80">
                              fx
                            </span>
                          )}
                          {label}
                          {renderSortIcon(col.sortKey)}
                        </span>
                        {renderResizeHandle(col.key)}
                      </th>
                    );
                  });
                })}
              </tr>
            </thead>

            <tbody>
              {visibleDetails.map((d, orderIdx) => {
                const { order, items } = d;
                const isCancelled = order.status === "cancelled";
                const stickyBg = isCancelled ? "bg-surface-subtle" : "bg-surface";
                const tcInfo = order.tracking_code_id
                  ? trackingById.get(order.tracking_code_id)
                  : null;

                const rowItems = items.length > 0 ? items : [null];
                const span = rowItems.length;

                return rowItems.map((item, itemIdx) => {
                  const isFirst = itemIdx === 0;
                  const ev = buildEvalCtx(d, item);
                  const comp = evaluateExcelRow(ev.ctx, formulaOverrides);

                  return (
                    <tr
                      key={`${order.id}-${item?.id ?? "empty"}`}
                      className={isCancelled ? "text-muted" : ""}
                    >
                      {orderedVisibleCols.map((col) => {
                        const groupEnd = groupEndKeys.has(col.key);

                        switch (col.key) {
                          case "stt":
                            if (!isFirst) return null;
                            return (
                              <td
                                key={col.key}
                                rowSpan={span}
                                style={{ left: 0 }}
                                onClick={() => onSelectOrder(order.id)}
                                title={
                                  lang === "en"
                                    ? "Click to open full order details"
                                    : "Bấm để mở chi tiết đơn shop"
                                }
                                className={`sticky z-20 cursor-pointer overflow-hidden border-b border-r border-b-border/70 border-r-border/65 px-2 py-[0.72rem] text-center align-middle tabular-nums text-subtle transition-colors hover:bg-surface-hover hover:text-accent ${stickyBg}`}
                              >
                                <div className="flex flex-col items-center leading-tight">
                                  <div className="inline-flex items-center gap-1">
                                    <StatusDot
                                      tone={orderStatusTone(order.status)}
                                      className="gap-0"
                                    >
                                      <span className="sr-only">
                                        {order.status}
                                      </span>
                                    </StatusDot>
                                    <span className="font-medium text-foreground">
                                      {orderIdx + 1}
                                    </span>
                                  </div>
                                  {tcInfo?.sub && (
                                    <span className="mt-0.5 max-w-full truncate text-[9.5px] text-muted">
                                      {tcInfo.sub}
                                    </span>
                                  )}
                                </div>
                              </td>
                            );

                          case "product":
                            return (
                              <td
                                key={col.key}
                                style={{ left: `${sttWidth}px` }}
                                onClick={(e) => {
                                  if (!item) {
                                    onSelectOrder(order.id);
                                    return;
                                  }
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setProductPicker({ item, rect });
                                }}
                                title={
                                  item
                                    ? `${item.product_name} · ${
                                        lang === "en"
                                          ? "Click to pick/change product (click STT for order detail)"
                                          : "Bấm để chọn/đổi sản phẩm (bấm STT để mở chi tiết đơn)"
                                      }`
                                    : lang === "en"
                                      ? "Click to open order details"
                                      : "Bấm để mở chi tiết đơn"
                                }
                                className={cn(
                                  "sticky z-20 cursor-pointer overflow-hidden truncate border-b border-r border-b-border/70 border-r-border-strong/80 px-3 py-[0.72rem] align-middle font-medium text-foreground shadow-[3px_0_8px_-3px_rgba(0,0,0,0.12)] transition-colors hover:bg-surface-hover hover:text-accent",
                                  productPicker?.item.id === item?.id &&
                                    "ring-2 ring-inset ring-accent/70",
                                  stickyBg
                                )}
                              >
                                {item ? item.product_name : "—"}
                              </td>
                            );

                          case "order_code":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-code`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(d, "shop_order_code", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={order.shop_order_code ?? ""}
                                display={
                                  <span className="block truncate text-[11.5px] text-subtle">
                                    {order.shop_order_code || "—"}
                                  </span>
                                }
                                align="left"
                                mono
                                title={order.shop_order_code ?? ""}
                              />
                            );

                          case "paid_vnd":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-paid`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(d, "paid_vnd", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={String(order.paid_vnd)}
                                display={
                                  <span className="font-semibold tabular-nums text-foreground">
                                    {formatVnd(order.paid_vnd)}
                                  </span>
                                }
                              />
                            );

                          case "total_with_transit":
                            if (!isFirst) return null;
                            return renderFormulaTd(
                              col.key,
                              "total_with_transit_vnd",
                              order.transit_shipping_vnd > 0 ||
                                Boolean(formulaOverrides.total_with_transit_vnd)
                                ? formatVnd(comp.total_with_transit_vnd)
                                : "—",
                              { rowSpan: span, groupEnd }
                            );

                          case "order_net_cny":
                            if (!isFirst) return null;
                            return renderFormulaTd(
                              col.key,
                              "order_net_cny",
                              formatCnyValue(comp.order_net_cny),
                              { rowSpan: span, groupEnd }
                            );

                          case "order_net_vnd":
                            if (!isFirst) return null;
                            return renderFormulaTd(
                              col.key,
                              "order_net_vnd",
                              formatVnd(comp.order_net_vnd),
                              { rowSpan: span, groupEnd }
                            );

                          case "rate_base":
                            if (!isFirst) return null;
                            return renderFormulaTd(
                              col.key,
                              "rate_base_vnd",
                              comp.rate_base_vnd > 0
                                ? formatVnd(comp.rate_base_vnd)
                                : "—",
                              { rowSpan: span, groupEnd, muted: true }
                            );

                          case "rate_eff":
                            if (!isFirst) return null;
                            return renderFormulaTd(
                              col.key,
                              "rate_effective_vnd",
                              comp.rate_effective_vnd > 0
                                ? formatVnd(comp.rate_effective_vnd)
                                : "—",
                              { rowSpan: span, groupEnd, muted: true }
                            );

                          case "item_gross_cny":
                            return item ? (
                              <EditableCell
                                key={col.key}
                                groupEnd={groupEnd}
                                cellKey={`i-${item.id}-gross`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitItemField(
                                      order.id,
                                      item,
                                      "gross_line",
                                      val
                                    )
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={fenToEditString(ev.lineGrossFen)}
                                display={
                                  <span className="tabular-nums text-foreground">
                                    {formatCnyFromFen(ev.lineGrossFen)}
                                  </span>
                                }
                              />
                            ) : (
                              <td
                                key={col.key}
                                className="border-b border-r border-b-border/70 border-r-border/55 bg-surface-subtle/55 px-2.5 py-2 text-right tabular-nums text-muted"
                              >
                                {formatCnyFromFen(ev.lineGrossFen)}
                              </td>
                            );

                          case "item_gross_vnd":
                            return renderFormulaTd(
                              col.key,
                              "item_gross_vnd",
                              comp.item_gross_vnd > 0
                                ? formatVnd(comp.item_gross_vnd)
                                : "—",
                              { groupEnd, muted: true }
                            );

                          case "item_disc_cny":
                            return item ? (
                              <EditableCell
                                key={col.key}
                                groupEnd={groupEnd}
                                cellKey={`i-${item.id}-disc`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitItemField(
                                      order.id,
                                      item,
                                      "disc_line",
                                      val
                                    )
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={fenToEditString(ev.lineDiscFen)}
                                display={
                                  <span className="tabular-nums text-foreground">
                                    {formatCnyFromFen(ev.lineDiscFen)}
                                  </span>
                                }
                              />
                            ) : (
                              <td
                                key={col.key}
                                className="border-b border-r border-b-border/70 border-r-border/55 bg-surface-subtle/55 px-2.5 py-2 text-right tabular-nums text-muted"
                              >
                                {formatCnyFromFen(ev.lineDiscFen)}
                              </td>
                            );

                          case "item_disc_vnd":
                            return renderFormulaTd(
                              col.key,
                              "item_disc_vnd",
                              comp.item_disc_vnd > 0
                                ? formatVnd(comp.item_disc_vnd)
                                : "—",
                              { groupEnd, muted: true }
                            );

                          case "disc_ship":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-shipdisc`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderDiscount(d, "ship", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={fenToEditString(ev.shipDiscFen)}
                                display={
                                  <span className="tabular-nums text-subtle">
                                    {formatCnyFromFen(ev.shipDiscFen)}
                                  </span>
                                }
                              />
                            );

                          case "disc_voucher":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-voucher`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderDiscount(d, "voucher", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={fenToEditString(ev.voucherDiscFen)}
                                display={
                                  <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                                    {formatCnyFromFen(ev.voucherDiscFen)}
                                  </span>
                                }
                              />
                            );

                          case "dom_ship":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-domship`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(
                                      d,
                                      "domestic_shipping_cny_fen",
                                      val
                                    )
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={fenToEditString(
                                  order.domestic_shipping_cny_fen
                                )}
                                display={
                                  <span className="tabular-nums text-subtle">
                                    {formatCnyFromFen(
                                      order.domestic_shipping_cny_fen
                                    )}
                                  </span>
                                }
                              />
                            );

                          case "transit_ship_cny":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-trshipcny`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(
                                      d,
                                      "transit_shipping_cny_fen",
                                      val
                                    )
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={fenToEditString(
                                  order.transit_shipping_cny_fen
                                )}
                                display={
                                  <span className="tabular-nums text-subtle">
                                    {formatCnyFromFen(
                                      order.transit_shipping_cny_fen
                                    )}
                                  </span>
                                }
                              />
                            );

                          case "transit_ship_vnd":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-trshipvnd`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(
                                      d,
                                      "transit_shipping_vnd",
                                      val
                                    )
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={String(order.transit_shipping_vnd)}
                                display={
                                  <span className="tabular-nums text-subtle">
                                    {order.transit_shipping_vnd > 0
                                      ? formatVnd(order.transit_shipping_vnd)
                                      : "—"}
                                  </span>
                                }
                              />
                            );

                          case "fx_fee":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-fxfee`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(d, "payment_fee_vnd", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={String(order.payment_fee_vnd)}
                                display={
                                  <span className="tabular-nums text-subtle">
                                    {formatVnd(order.payment_fee_vnd)}
                                  </span>
                                }
                              />
                            );

                          case "color":
                            return item ? (
                              <EditableCell
                                key={col.key}
                                groupEnd={groupEnd}
                                cellKey={`i-${item.id}-color`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitItemField(order.id, item, "color", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={item.color}
                                display={
                                  <span className="block truncate text-foreground">
                                    {item.color || "—"}
                                  </span>
                                }
                                align="left"
                                title={item.color}
                              />
                            ) : (
                              <td
                                key={col.key}
                                className="border-b border-r border-b-border/70 border-r-border/55 bg-surface px-2.5 py-2 text-muted"
                              >
                                —
                              </td>
                            );

                          case "size":
                            return item ? (
                              <EditableCell
                                key={col.key}
                                groupEnd={groupEnd}
                                cellKey={`i-${item.id}-size`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitItemField(order.id, item, "size", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={item.size}
                                display={
                                  <span className="block truncate text-subtle">
                                    {item.size || "—"}
                                  </span>
                                }
                                align="center"
                                title={item.size}
                              />
                            ) : (
                              <td
                                key={col.key}
                                className="border-b border-r border-b-border/70 border-r-border/55 bg-surface px-2.5 py-2 text-center text-muted"
                              >
                                —
                              </td>
                            );

                          case "qty":
                            return item ? (
                              <EditableCell
                                key={col.key}
                                groupEnd={groupEnd}
                                cellKey={`i-${item.id}-qty`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitItemField(order.id, item, "qty", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={String(item.qty)}
                                display={
                                  <span className="font-semibold tabular-nums text-foreground">
                                    {item.qty.toLocaleString("vi-VN")}
                                  </span>
                                }
                                align="center"
                              />
                            ) : (
                              <td
                                key={col.key}
                                className="border-b border-r border-b-border/70 border-r-border-strong/80 bg-surface px-2.5 py-2 text-center tabular-nums text-muted"
                              >
                                0
                              </td>
                            );

                          case "shop_name":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-shop`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(d, "shop_name", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={order.shop_name ?? ""}
                                display={
                                  <span className="block truncate text-subtle">
                                    {order.shop_name || "—"}
                                  </span>
                                }
                                align="left"
                                title={order.shop_name ?? ""}
                              />
                            );

                          case "seller_note":
                            if (!isFirst) return null;
                            return (
                              <EditableCell
                                key={col.key}
                                rowSpan={span}
                                groupEnd={groupEnd}
                                cellKey={`o-${order.id}-note`}
                                activeKey={activeKey}
                                draft={draft}
                                onStartEdit={(k, v) =>
                                  beginEdit(k, v, (val) =>
                                    commitOrderField(d, "seller_note", val)
                                  )
                                }
                                onChangeDraft={setDraft}
                                onCommit={commitCurrent}
                                onCancel={cancelEdit}
                                initialValue={order.seller_note ?? ""}
                                display={
                                  <span className="block truncate text-muted">
                                    {order.seller_note || "—"}
                                  </span>
                                }
                                align="left"
                                title={order.seller_note ?? ""}
                              />
                            );

                          case "unit_cost_orig":
                            return renderFormulaTd(
                              col.key,
                              "unit_cost_orig_vnd",
                              comp.unit_cost_orig_vnd > 0
                                ? formatVnd(comp.unit_cost_orig_vnd)
                                : "—",
                              { groupEnd, muted: true }
                            );

                          case "unit_cost_net":
                            return renderFormulaTd(
                              col.key,
                              "unit_cost_net_vnd",
                              comp.unit_cost_net_vnd > 0
                                ? formatVnd(comp.unit_cost_net_vnd)
                                : "—",
                              { groupEnd, accent: true }
                            );

                          default:
                            return null;
                        }
                      })}
                    </tr>
                  );
                });
              })}
            </tbody>

            {/* Sticky Bottom Reconciled Totals Row — matches visible column order dynamically */}
            <tfoot className="sticky bottom-0 z-30 font-semibold text-foreground">
              <tr>
                {orderedVisibleCols.map((col) => {
                  const groupEnd = groupEndKeys.has(col.key);
                  const borderCls = groupEnd
                    ? "border-t border-r border-t-border border-r-border-strong/80"
                    : "border-t border-r border-t-border border-r-border/55";

                  if (col.key === "stt") {
                    return (
                      <td
                        key="ft-stt"
                        style={{ left: 0 }}
                        className="sticky z-40 border-t border-r border-t-border border-r-border/65 bg-surface-subtle px-2 py-2.5 text-center text-[11px] text-muted"
                      >
                        Σ
                      </td>
                    );
                  }
                  if (col.key === "product") {
                    return (
                      <td
                        key="ft-prod"
                        style={{ left: `${sttWidth}px`, width: `${prodWidth}px` }}
                        className="sticky z-40 truncate border-t border-r border-t-border border-r-border-strong/80 bg-surface-subtle px-2.5 py-2.5 text-xs shadow-[3px_0_8px_-3px_rgba(0,0,0,0.12)]"
                      >
                        {lang === "en" ? "Total" : "Tổng cộng"}
                        {totals.cancelledCount > 0 && (
                          <span className="ml-1.5 font-normal text-muted">
                            ({lang === "en" ? "excl." : "trừ"}{" "}
                            {totals.cancelledCount}{" "}
                            {lang === "en" ? "void" : "hủy"})
                          </span>
                        )}
                      </td>
                    );
                  }

                  let content: React.ReactNode = "";
                  let align = "text-right";
                  let tone = "";
                  switch (col.key) {
                    case "paid_vnd":
                      content = formatVnd(totals.paidVnd);
                      break;
                    case "total_with_transit":
                      content =
                        totals.transitShipVnd > 0 ||
                        Boolean(formulaOverrides.total_with_transit_vnd)
                          ? formatVnd(totals.totalWithTransitVnd)
                          : "—";
                      tone = "text-accent";
                      break;
                    case "order_net_cny":
                      content = formatCnyValue(totals.netOrderCny);
                      break;
                    case "order_net_vnd":
                      content = formatVnd(totals.netPaidVnd);
                      break;
                    case "item_gross_cny":
                      content = formatCnyFromFen(totals.grossCnyFen);
                      break;
                    case "item_gross_vnd":
                      content =
                        totals.grossVnd > 0 ? formatVnd(totals.grossVnd) : "—";
                      tone = "text-muted";
                      break;
                    case "item_disc_cny":
                      content = formatCnyFromFen(totals.discountedCnyFen);
                      break;
                    case "item_disc_vnd":
                      content =
                        totals.discountedVnd > 0
                          ? formatVnd(totals.discountedVnd)
                          : "—";
                      tone = "text-muted";
                      break;
                    case "disc_ship":
                      content = formatCnyFromFen(totals.shipDiscCnyFen);
                      break;
                    case "disc_voucher":
                      content = formatCnyFromFen(totals.voucherDiscCnyFen);
                      tone = "text-emerald-700 dark:text-emerald-400";
                      break;
                    case "dom_ship":
                      content = formatCnyFromFen(totals.domesticShipCnyFen);
                      break;
                    case "transit_ship_cny":
                      content = formatCnyFromFen(totals.transitShipCnyFen);
                      break;
                    case "transit_ship_vnd":
                      content =
                        totals.transitShipVnd > 0
                          ? formatVnd(totals.transitShipVnd)
                          : "—";
                      break;
                    case "fx_fee":
                      content = formatVnd(totals.paymentFeeVnd);
                      break;
                    case "qty":
                      content = totals.totalQty.toLocaleString("vi-VN");
                      align = "text-center";
                      break;
                    default:
                      content = "";
                  }

                  return (
                    <td
                      key={`ft-${col.key}`}
                      className={`${borderCls} bg-surface-subtle px-2.5 py-2.5 text-xs tabular-nums whitespace-nowrap ${align} ${tone}`}
                    >
                      {content}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Quiet Editing & Formula Legend Footer */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted ${
          isFull
            ? "pt-1"
            : "border-t border-border/65 bg-surface-subtle/20 px-5 py-2"
        }`}
      >
        <span>
          {lang === "en"
            ? "Click light cells to edit inline · Click any shaded fx cell to edit its formula · Drag column borders to resize."
            : "Bấm ô sáng để sửa trực tiếp · Bấm ô công thức (fx) để chỉnh công thức · Kéo mép tiêu đề để chỉnh độ rộng cột."}
        </span>
        <button
          type="button"
          onClick={() => openFormulaEditor(null)}
          className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
        >
          <Calculator className="h-3 w-3" strokeWidth={1.75} />
          <span>
            {lang === "en" ? "Customize formulas" : "Tuỳ chỉnh công thức"}
          </span>
        </button>
      </div>

      {/* Transit Shipping & Weight Allocation Breakdown (Full-Sheet Mode) */}
      {isFull && parcelsWithShipping.length > 0 && (
        <div className="rounded-xl border border-border/85 bg-surface-subtle/30 p-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Truck className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
            <span>
              {lang === "en"
                ? "Transit Parcel Shipping & Weight Allocation"
                : "Bảng phân bổ ship trung chuyển & cân nặng"}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {parcelsWithShipping.map((tc) => {
              const linked = details.filter(
                (d) => d.order.tracking_code_id === tc.id
              );
              return (
                <div
                  key={tc.id}
                  className="rounded-lg border border-border/80 bg-surface p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                    <span className="font-mono font-medium text-foreground">
                      {tc.tracking_code}
                      {tc.sub_batch ? (
                        <span className="ml-1.5 font-sans text-[11px] text-muted">
                          · {tc.sub_batch}
                        </span>
                      ) : null}
                    </span>
                    <span className="font-semibold tabular-nums text-accent">
                      {formatCnyFromFen(tc.total_shipping_cny_fen ?? 0)}
                      {(tc.total_shipping_vnd ?? 0) > 0
                        ? ` · ${formatVnd(tc.total_shipping_vnd)}`
                        : ""}
                    </span>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11.5px] tabular-nums text-subtle sm:grid-cols-4">
                    <div>
                      <dt className="text-[10.5px] text-muted">
                        {lang === "en" ? "1st kg" : "Cân đầu"}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {tc.first_kg_fee_cny_fen != null
                          ? formatCnyFromFen(tc.first_kg_fee_cny_fen)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10.5px] text-muted">
                        {lang === "en" ? "Extra kg" : "Thêm kg"}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {tc.extra_kg_fee_cny_fen != null
                          ? formatCnyFromFen(tc.extra_kg_fee_cny_fen)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10.5px] text-muted">
                        {lang === "en" ? "Tax / other" : "Thuế & khác"}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {tc.other_tax_cny_fen != null
                          ? formatCnyFromFen(tc.other_tax_cny_fen)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10.5px] text-muted">
                        {lang === "en" ? "Total weight" : "Tổng cân"}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {formatKgFromGrams(tc.total_weight_g)}
                      </dd>
                    </div>
                  </dl>
                  {linked.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-border/65 pt-2 text-[11px] tabular-nums">
                      {linked.map((d, i) => (
                        <button
                          key={d.order.id}
                          type="button"
                          onClick={() => onSelectOrder(d.order.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-subtle/60 px-2 py-0.5 text-subtle hover:border-accent hover:text-foreground"
                        >
                          <span className="font-medium text-foreground">
                            {d.order.shop_name || `#${i + 1}`}
                          </span>
                          <span>{formatKgFromGrams(d.order.weight_g)}</span>
                          {d.order.weight_share_bps != null && (
                            <span className="text-accent">
                              ({formatBpsPercent(d.order.weight_share_bps)})
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  const pickerOverlay = productPicker ? (
    <ProductPickerPopover
      anchorRect={productPicker.rect}
      products={catalogProducts}
      currentProductId={productPicker.item.product_id}
      currentProductName={productPicker.item.product_name}
      onSelect={(sel) => void handlePickProduct(sel)}
      onClose={() => setProductPicker(null)}
    />
  ) : null;

  if (expanded) {
    return (
      <>
        {createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
            onMouseDown={() => setExpanded(false)}
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              style={{ boxShadow: "var(--shadow-modal)" }}
              className="animate-modal-in flex max-h-[94vh] w-[96vw] flex-col overflow-hidden rounded-2xl border border-border/90 bg-surface p-5"
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-medium text-foreground">
                  {batch.batch_code} ·{" "}
                  {lang === "en" ? "Excel Sheet View" : "Bảng chi tiết đợt hàng"}
                </h3>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {spreadsheetContent(true)}
              </div>
            </div>
          </div>,
          document.body
        )}
        {pickerOverlay}
      </>
    );
  }

  return (
    <>
      {spreadsheetContent(false)}
      {pickerOverlay}
    </>
  );
}
