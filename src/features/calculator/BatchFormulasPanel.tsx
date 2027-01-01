import { useEffect, useMemo, useState } from "react";
import { Check, RotateCcw, Sparkles } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { BatchSummary, listBatches } from "@/features/batches/api";
import {
  getOrderDetail,
  listOrdersByBatch,
  PurchaseOrder,
  PurchaseOrderDetail,
} from "@/features/purchase-orders/api";
import { evaluateFormula } from "@/lib/formulaEngine";
import { formatCnyFromFen, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  evaluateExcelRow,
  EXCEL_FORMULA_SPECS,
  ExcelFormulaKey,
  ExcelFormulaOverrides,
  ExcelRowEvalContext,
  FORMULA_VARIABLES_DOC,
  getFormulaExpr,
  loadExcelFormulas,
  saveExcelFormulas,
} from "./batchExcelFormulas";

const QUICK_FUNCTIONS = [
  { label: "round(x)", insert: "round()" },
  { label: "ceil(x)", insert: "ceil()" },
  { label: "floor(x)", insert: "floor()" },
  { label: "min(a,b)", insert: "min(, )" },
  { label: "max(a,b)", insert: "max(, )" },
  { label: "if(c,a,b)", insert: "if( > 0, , )" },
];

interface BatchFormulasPanelProps {
  initialFormulaKey?: ExcelFormulaKey | null;
  onSavedNotice?: (msg: string) => void;
}

function formatPreviewValue(val: number, unit: "vnd" | "cny"): string {
  if (unit === "cny") return formatCnyFromFen(Math.round(val * 100));
  return formatVnd(Math.round(val));
}

function buildContextFromDetail(d: PurchaseOrderDetail): ExcelRowEvalContext {
  const { order, discounts, items, pricing } = d;
  const item = items[0] ?? null;
  const shipDiscFen = discounts
    .filter((x) => ["ship", "shipping"].includes(x.discount_type.toLowerCase()))
    .reduce((s, x) => s + x.amount_cny_fen, 0);
  const voucherDiscFen = discounts
    .filter((x) => !["ship", "shipping"].includes(x.discount_type.toLowerCase()))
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
    qty: item ? item.qty : 1,
    order_qty: orderQty,
    unit_cost_orig_default: item?.allocated_cost_vnd_original ?? 0,
    unit_cost_net_default: item?.allocated_cost_vnd_net ?? 0,
  };
}

export function BatchFormulasPanel({
  initialFormulaKey,
  onSavedNotice,
}: BatchFormulasPanelProps) {
  const { lang } = useI18n();
  const [overrides, setOverrides] =
    useState<ExcelFormulaOverrides>(loadExcelFormulas);
  const [selectedKey, setSelectedKey] = useState<ExcelFormulaKey>(
    initialFormulaKey ?? EXCEL_FORMULA_SPECS[0].key
  );
  const [draftExpr, setDraftExpr] = useState<string>(() =>
    getFormulaExpr(
      initialFormulaKey ?? EXCEL_FORMULA_SPECS[0].key,
      loadExcelFormulas()
    )
  );

  // Real-order live test data
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [sampleBatchId, setSampleBatchId] = useState<string>("");
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [sampleOrderId, setSampleOrderId] = useState<string>("");
  const [sampleDetail, setSampleDetail] = useState<PurchaseOrderDetail | null>(
    null
  );

  useEffect(() => {
    if (initialFormulaKey) {
      setSelectedKey(initialFormulaKey);
      setDraftExpr(getFormulaExpr(initialFormulaKey, overrides));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFormulaKey]);

  useEffect(() => {
    let cancelled = false;
    void listBatches()
      .then((list) => {
        if (cancelled) return;
        setBatches(list);
        if (list.length > 0) setSampleBatchId(String(list[0].id));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!sampleBatchId) {
      setOrders([]);
      setSampleOrderId("");
      setSampleDetail(null);
      return;
    }
    let cancelled = false;
    void listOrdersByBatch(Number(sampleBatchId))
      .then((list) => {
        if (cancelled) return;
        setOrders(list);
        if (list.length > 0) setSampleOrderId(String(list[0].id));
        else {
          setSampleOrderId("");
          setSampleDetail(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sampleBatchId]);

  useEffect(() => {
    if (!sampleOrderId) {
      setSampleDetail(null);
      return;
    }
    let cancelled = false;
    void getOrderDetail(Number(sampleOrderId))
      .then((detail) => {
        if (!cancelled) setSampleDetail(detail);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sampleOrderId]);

  const activeSpec =
    EXCEL_FORMULA_SPECS.find((s) => s.key === selectedKey) ??
    EXCEL_FORMULA_SPECS[0];

  const sampleCtx = useMemo(
    () => (sampleDetail ? buildContextFromDetail(sampleDetail) : null),
    [sampleDetail]
  );

  // Live evaluation of the currently edited expression against real order context
  const livePreview = useMemo(() => {
    const ctx: ExcelRowEvalContext = sampleCtx ?? {
      paid_vnd: 465786,
      fx_fee_vnd: 13567,
      transit_ship_vnd: 45000,
      transit_ship_cny: 3.25,
      dom_ship_cny: 0,
      ship_disc_cny: 0,
      voucher_cny: 22.8,
      order_gross_cny: 129,
      order_disc_cny: 106.2,
      order_net_cny_default: 106.2,
      item_gross_cny: 129,
      item_disc_cny: 106.2,
      qty: 1,
      order_qty: 1,
      unit_cost_orig_default: 565800,
      unit_cost_net_default: 465786,
    };
    const previewOverrides: ExcelFormulaOverrides = {
      ...overrides,
      [selectedKey]: draftExpr.trim() || activeSpec.defaultExpr,
    };
    const computed = evaluateExcelRow(ctx, previewOverrides);
    const check = evaluateFormula(draftExpr, { ...ctx, ...computed });
    return { check, isSampleReal: Boolean(sampleCtx) };
  }, [sampleCtx, overrides, selectedKey, draftExpr, activeSpec.defaultExpr]);

  const isDirty = draftExpr.trim() !== getFormulaExpr(selectedKey, overrides);
  const isCustomized = Boolean(overrides[selectedKey]);
  const customizedCount = Object.keys(overrides).length;

  function selectFormula(key: ExcelFormulaKey) {
    setSelectedKey(key);
    setDraftExpr(getFormulaExpr(key, overrides));
  }

  function handleSaveCurrent() {
    if (!livePreview.check.ok) return;
    const trimmed = draftExpr.trim();
    const next: ExcelFormulaOverrides = { ...overrides };
    if (!trimmed || trimmed === activeSpec.defaultExpr) {
      delete next[selectedKey];
    } else {
      next[selectedKey] = trimmed;
    }
    setOverrides(next);
    saveExcelFormulas(next);
    onSavedNotice?.(
      lang === "en"
        ? `Updated formula for "${activeSpec.labelEn}".`
        : `Đã lưu công thức cho cột "${activeSpec.labelVi}".`
    );
  }

  function handleResetCurrent() {
    const next: ExcelFormulaOverrides = { ...overrides };
    delete next[selectedKey];
    setOverrides(next);
    saveExcelFormulas(next);
    setDraftExpr(activeSpec.defaultExpr);
    onSavedNotice?.(
      lang === "en"
        ? `Restored default formula for "${activeSpec.labelEn}".`
        : `Đã khôi phục công thức mặc định cho cột "${activeSpec.labelVi}".`
    );
  }

  function handleResetAll() {
    setOverrides({});
    saveExcelFormulas({});
    setDraftExpr(activeSpec.defaultExpr);
    onSavedNotice?.(
      lang === "en"
        ? "Restored all batch sheet formulas to default."
        : "Đã khôi phục toàn bộ công thức bảng nhập về mặc định."
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT COLUMN: All 9 Calculated Batch Sheet Columns */}
      <div className="space-y-2 lg:col-span-5">
        <div className="flex items-center justify-between px-1 text-xs text-muted">
          <span>
            {lang === "en"
              ? `${EXCEL_FORMULA_SPECS.length} calculated columns`
              : `${EXCEL_FORMULA_SPECS.length} cột công thức bảng nhập`}
          </span>
          {customizedCount > 0 && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              <span>
                {lang === "en"
                  ? `Reset all (${customizedCount})`
                  : `Đặt lại tất cả (${customizedCount})`}
              </span>
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {EXCEL_FORMULA_SPECS.map((spec) => {
            const active = spec.key === selectedKey;
            const custom = Boolean(overrides[spec.key]);
            const expr = getFormulaExpr(spec.key, overrides);
            return (
              <button
                key={spec.key}
                type="button"
                onClick={() => selectFormula(spec.key)}
                className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                  active
                    ? "border-accent bg-accent-soft/55 shadow-2xs"
                    : "border-border/85 bg-surface hover:border-border-strong hover:bg-surface-hover/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-medium text-muted">
                    {lang === "en" ? spec.groupEn : spec.groupVi}
                  </span>
                  {custom ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                      {lang === "en" ? "Custom" : "Tuỳ chỉnh"}
                    </span>
                  ) : (
                    <span className="text-[10px] text-muted">
                      {lang === "en" ? "Default" : "Mặc định"}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[13px] font-medium text-foreground">
                  {lang === "en" ? spec.labelEn : spec.labelVi}
                </p>
                <p className="mt-1 truncate font-mono text-[11px] text-muted">
                  = {expr}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT COLUMN: Spacious Formula Studio + Live Real-Order Test */}
      <div className="lg:col-span-7">
        <div className="atelier-sheet space-y-5 rounded-2xl border border-border/90 bg-surface p-5">
          {/* Selected Column Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/75 pb-4">
            <div>
              <p className="text-[11px] font-medium text-accent">
                {lang === "en" ? activeSpec.groupEn : activeSpec.groupVi}
              </p>
              <h3 className="mt-0.5 font-display text-lg font-medium text-foreground">
                {lang === "en" ? activeSpec.labelEn : activeSpec.labelVi}
              </h3>
              <p className="mt-1 text-xs text-muted">
                {lang === "en" ? activeSpec.hintEn : activeSpec.hintVi}
              </p>
            </div>
            {isCustomized && (
              <button
                type="button"
                onClick={handleResetCurrent}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{lang === "en" ? "Restore default" : "Về mặc định"}</span>
              </button>
            )}
          </div>

          {/* Expression Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-subtle">
                {lang === "en" ? "Formula expression" : "Biểu thức công thức (=)"}
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_FUNCTIONS.map((fn) => (
                  <button
                    key={fn.label}
                    type="button"
                    onClick={() =>
                      setDraftExpr((prev) =>
                        prev ? `${prev} ${fn.insert}` : fn.insert
                      )
                    }
                    className="rounded-md border border-border/80 bg-surface-subtle/60 px-1.5 py-0.5 font-mono text-[10.5px] text-subtle hover:border-accent hover:text-accent"
                  >
                    {fn.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              value={draftExpr}
              onChange={(e) => setDraftExpr(e.target.value)}
              className="w-full rounded-xl border border-border-strong/90 bg-surface-subtle/30 px-3.5 py-2.5 font-mono text-[13px] leading-relaxed text-foreground outline-none transition-colors focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/15"
            />
          </div>

          {/* Clickable Variables */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-subtle">
              {lang === "en"
                ? "Click a variable to insert into expression:"
                : "Bấm vào biến để chèn vào biểu thức:"}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {FORMULA_VARIABLES_DOC.map((v) => (
                <button
                  key={v.name}
                  type="button"
                  title={lang === "en" ? v.en : v.vi}
                  onClick={() =>
                    setDraftExpr((prev) =>
                      prev ? `${prev} ${v.name}` : v.name
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/85 bg-surface-subtle/45 px-2 py-1 text-[11px] transition-colors hover:border-accent hover:bg-accent-soft/40"
                >
                  <span className="font-mono font-medium text-foreground">
                    {v.name}
                  </span>
                  <span className="text-muted">
                    · {lang === "en" ? v.en : v.vi}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Live Test Preview against Real Shop Order */}
          <div className="rounded-xl border border-border/85 bg-surface-subtle/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                <span>
                  {lang === "en"
                    ? "Live calculation preview"
                    : "Chạy thử trực tiếp trên đơn thực tế"}
                </span>
              </span>

              {batches.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-32">
                    <Select
                      uiSize="sm"
                      value={sampleBatchId}
                      onChange={(e) => setSampleBatchId(e.target.value)}
                    >
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batch_code}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {orders.length > 0 && (
                    <div className="w-44">
                      <Select
                        uiSize="sm"
                        value={sampleOrderId}
                        onChange={(e) => setSampleOrderId(e.target.value)}
                      >
                        {orders.map((o, idx) => (
                          <option key={o.id} value={o.id}>
                            #{idx + 1} · {o.shop_name || o.shop_order_code || `Đơn ${o.id}`}
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-border/70 pt-3">
              <span className="text-xs text-muted">
                {livePreview.isSampleReal
                  ? lang === "en"
                    ? "Computed result for selected order:"
                    : "Kết quả tính cho đơn đang chọn:"
                  : lang === "en"
                    ? "Sample order preview:"
                    : "Kết quả thử trên dữ liệu mẫu:"}
              </span>
              {livePreview.check.ok ? (
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  {formatPreviewValue(livePreview.check.value, activeSpec.unit)}
                </span>
              ) : (
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {livePreview.check.error}
                </span>
              )}
            </div>
          </div>

          {/* Save Action Bar */}
          <div className="flex items-center justify-between gap-2 border-t border-border/75 pt-4">
            <p className="text-[11.5px] text-muted">
              {lang === "en"
                ? "Changes apply immediately to every Import Batch Excel sheet."
                : "Thay đổi sẽ tự động áp dụng ngay cho tất cả bảng Excel ở Đợt nhập hàng."}
            </p>
            <button
              type="button"
              disabled={!livePreview.check.ok || !isDirty}
              onClick={handleSaveCurrent}
              className="btn-accent inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-4 text-xs font-medium disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{lang === "en" ? "Save formula" : "Lưu công thức"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
