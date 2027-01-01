import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  Edit3,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  TableProperties,
  Trash2,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { NavSection, WorkspaceId } from "@/components/ui/Sidebar";
import { BatchSummary, listBatches } from "@/features/batches/api";
import {
  applyFormulaResult,
  createFormula,
  CustomFormula,
  deleteFormula,
  FormulaTargetScope,
  FormulaVariableDef,
  listFormulas,
  updateFormula,
} from "@/features/calculator/api";
import { BatchFormulasPanel } from "@/features/calculator/BatchFormulasPanel";
import {
  EXCEL_FORMULA_SPECS,
  ExcelFormulaKey,
} from "@/features/calculator/batchExcelFormulas";
import { InventoryItem, listInventory } from "@/features/inventory/api";
import { listOrdersByBatch, PurchaseOrder } from "@/features/purchase-orders/api";
import { evaluateFormula, extractVariables } from "@/lib/formulaEngine";
import { extractErrorMessage, formatKgFromGrams, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { getCached, setCached } from "@/lib/viewCache";

const SCOPE_META: {
  id: FormulaTargetScope;
  vi: string;
  en: string;
  hintVi: string;
  hintEn: string;
}[] = [
  {
    id: "variant_sale_price",
    vi: "Giá bán lẻ SKU",
    en: "SKU Retail Price",
    hintVi: "Cập nhật trực tiếp giá bán mặc định cho 1 hoặc nhiều biến thể SKU.",
    hintEn: "Update default retail sale price on one or more SKUs.",
  },
  {
    id: "order_payment_fee",
    vi: "Phí chuyển đổi đơn shop",
    en: "Order FX / Payment Fee",
    hintVi: "Ghi đè phí thanh toán và tự động tính lại giá vốn đơn shop.",
    hintEn: "Set payment fee on selected shop order(s) and recalculate unit costs.",
  },
  {
    id: "order_transit_shipping",
    vi: "Ship vận chuyển đơn shop",
    en: "Order Transit Shipping",
    hintVi: "Ghi đè phí vận chuyển TQ-VN và tự động tính lại giá vốn đơn shop.",
    hintEn: "Set transit shipping VND on selected shop order(s) and recalculate unit costs.",
  },
  {
    id: "cashflow_expense",
    vi: "Ghi Khoản Chi (Thu chi)",
    en: "Record Expense (Cashflow)",
    hintVi: "Tạo nhanh một khoản chi trong sổ thu chi với kết quả vừa tính.",
    hintEn: "Create a manual expense entry in Cashflow Ledger.",
  },
  {
    id: "cashflow_income",
    vi: "Ghi Khoản Thu (Thu chi)",
    en: "Record Income (Cashflow)",
    hintVi: "Tạo nhanh một khoản thu trong sổ thu chi với kết quả vừa tính.",
    hintEn: "Create a manual income entry in Cashflow Ledger.",
  },
  {
    id: "standalone",
    vi: "Tính độc lập (nháp)",
    en: "Standalone Calculation",
    hintVi: "Dùng để tính nhanh, sao chép kết quả hoặc chọn đích áp dụng bên dưới.",
    hintEn: "Calculate freely, copy result, or pick a target scope below.",
  },
];

const QUICK_FUNCTIONS = [
  { label: "round(x)", insert: "round()" },
  { label: "ceil(x)", insert: "ceil()" },
  { label: "floor(x)", insert: "floor()" },
  { label: "min(a,b)", insert: "min(, )" },
  { label: "max(a,b)", insert: "max(, )" },
  { label: "if(c,a,b)", insert: "if( > 0, , )" },
];

interface FormulaPreset {
  id: string;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
  expression: string;
  scope: FormulaTargetScope;
  unit: string;
  vars: FormulaVariableDef[];
}

const FORMULA_PRESETS: FormulaPreset[] = [
  {
    id: "margin45",
    labelVi: "Định giá biên 45%",
    labelEn: "45% margin pricing",
    descVi: "Tính giá bán lẻ đạt biên lợi nhuận mục tiêu, làm tròn nghìn đồng.",
    descEn: "Retail price for target gross margin, rounded to nearest 1,000 VND.",
    expression: "round(unit_cost / (1 - margin_pct / 100), -3)",
    scope: "variant_sale_price",
    unit: "₫",
    vars: [
      { key: "unit_cost", label: "Giá vốn (₫)", defaultValue: 150000 },
      { key: "margin_pct", label: "Biên lãi (%)", defaultValue: 45 },
    ],
  },
  {
    id: "cny3pct",
    labelVi: "Đổi tệ + 3% phí CĐ",
    labelEn: "CNY + 3% FX fee",
    descVi: "Quy đổi tiền hàng Nhân dân tệ sang VNĐ kèm phí thanh toán.",
    descEn: "Convert CNY amount to VND including payment/FX fee.",
    expression: "round(cny * fx_rate * (1 + fee_pct / 100), 0)",
    scope: "standalone",
    unit: "₫",
    vars: [
      { key: "cny", label: "Số tiền (¥)", defaultValue: 100 },
      { key: "fx_rate", label: "Tỷ giá (₫/¥)", defaultValue: 3650 },
      { key: "fee_pct", label: "Phí CĐ (%)", defaultValue: 3 },
    ],
  },
  {
    id: "ship1688",
    labelVi: "Cước ship 1688 theo kg",
    labelEn: "1688 shipping by kg",
    descVi: "Tính cước kg đầu + kg thêm làm tròn lên theo quy chuẩn 1688.",
    descEn: "First kg plus rounded-up extra kg shipping tier.",
    expression: "first_kg + max(0, ceil(weight_kg - 1)) * extra_kg",
    scope: "order_transit_shipping",
    unit: "¥",
    vars: [
      { key: "first_kg", label: "Cước kg đầu (¥)", defaultValue: 12 },
      { key: "weight_kg", label: "Cân nặng (kg)", defaultValue: 3.5 },
      { key: "extra_kg", label: "Cước kg thêm (¥)", defaultValue: 6 },
    ],
  },
];

function parseVariablesJson(raw: string, expression: string): FormulaVariableDef[] {
  const detected = extractVariables(expression);
  let parsed: FormulaVariableDef[] = [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      parsed = arr
        .filter((x) => x && typeof x.key === "string")
        .map((x) => ({
          key: String(x.key),
          label: typeof x.label === "string" && x.label.trim() ? x.label : String(x.key),
          defaultValue: Number.isFinite(Number(x.defaultValue)) ? Number(x.defaultValue) : 0,
        }));
    }
  } catch {
    parsed = [];
  }
  const map = new Map(parsed.map((v) => [v.key, v]));
  return detected.map(
    (key) =>
      map.get(key) ?? {
        key,
        label: key,
        defaultValue: 0,
      }
  );
}

function formatFormulaOutput(value: number, unit: string): string {
  if (unit === "₫" || unit.toLowerCase() === "vnd") {
    return formatVnd(value);
  }
  const formatted = new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 3,
  }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

interface CalculatorViewProps {
  onNavigate?: (section: NavSection, workspace?: WorkspaceId) => void;
}

interface BatchFormulaRoutePayload {
  key: ExcelFormulaKey | null;
  returnBatchId?: number | null;
}

export function CalculatorView({ onNavigate }: CalculatorViewProps = {}) {
  const { lang } = useI18n();
  const initialRoute = useMemo(() => {
    const payload = getCached<BatchFormulaRoutePayload | null>(
      "calculator:open_batch_formula"
    );
    if (payload) {
      setCached("calculator:open_batch_formula", null);
    }
    return payload;
  }, []);

  const [workspaceMode, setWorkspaceMode] = useState<"custom" | "batch_sheet">(
    initialRoute ? "batch_sheet" : "custom"
  );
  const [returnBatchId] = useState<number | null>(
    initialRoute?.returnBatchId ?? null
  );
  const [initialBatchFormulaKey] = useState<ExcelFormulaKey | null>(
    initialRoute?.key ?? null
  );

  const cachedFormulas = getCached<CustomFormula[]>("formulas");
  const [leftTab, setLeftTab] = useState<"formulas" | "pad">("formulas");
  const [formulas, setFormulas] = useState<CustomFormula[]>(cachedFormulas ?? []);
  const [selectedId, setSelectedId] = useState<number | null>(
    cachedFormulas && cachedFormulas.length > 0 ? cachedFormulas[0].id : null
  );
  const [mode, setMode] = useState<"run" | "edit" | "create">("run");

  const [loading, setLoading] = useState(!cachedFormulas);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingDeleteFormula, setPendingDeleteFormula] = useState<CustomFormula | null>(null);

  // Runner state
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [applyScope, setApplyScope] = useState<FormulaTargetScope>("standalone");
  const [applyNote, setApplyNote] = useState("");
  const [applying, setApplying] = useState(false);

  // Editor state
  const [edName, setEdName] = useState("");
  const [edExpression, setEdExpression] = useState("");
  const [edDescription, setEdDescription] = useState("");
  const [edScope, setEdScope] = useState<FormulaTargetScope>("variant_sale_price");
  const [edUnit, setEdUnit] = useState("₫");
  const [edVars, setEdVars] = useState<FormulaVariableDef[]>([]);
  const [savingFormula, setSavingFormula] = useState(false);

  // Target data for Apply Panel
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [skuSearch, setSkuSearch] = useState("");
  const [selectedSkuIds, setSelectedSkuIds] = useState<number[]>([]);

  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);

  // Quick Pad state
  const [padExpr, setPadExpr] = useState("(34.27 + 28.52) * 4302");
  const [padHistory, setPadHistory] = useState<{ expr: string; result: number }[]>([]);

  const selectedFormula = useMemo(
    () => formulas.find((f) => f.id === selectedId) ?? null,
    [formulas, selectedId]
  );

  const loadFormulas = useCallback(async (preferredId?: number | null) => {
    if (!getCached("formulas")) {
      setLoading(true);
    }
    setError(null);
    try {
      const list = await listFormulas();
      setCached("formulas", list);
      setFormulas(list);
      if (preferredId && list.some((f) => f.id === preferredId)) {
        setSelectedId(preferredId);
      } else if (list.length > 0) {
        setSelectedId((prev) => (prev && list.some((f) => f.id === prev) ? prev : list[0].id));
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFormulas();
  }, [loadFormulas]);

  // Load SKUs & Batches lazily when applyScope needs them
  useEffect(() => {
    if (applyScope === "variant_sale_price" && inventoryItems.length === 0) {
      void listInventory("", "all")
        .then((res) => setInventoryItems(res.items))
        .catch(() => {});
    }
    if (
      (applyScope === "order_payment_fee" || applyScope === "order_transit_shipping") &&
      batches.length === 0
    ) {
      void listBatches()
        .then((list) => {
          setBatches(list);
          if (list.length > 0) setSelectedBatchId(list[0].id);
        })
        .catch(() => {});
    }
  }, [applyScope, inventoryItems.length, batches.length]);

  useEffect(() => {
    if (!selectedBatchId) {
      setOrders([]);
      return;
    }
    void listOrdersByBatch(selectedBatchId)
      .then((list) => {
        setOrders(list);
        setSelectedOrderIds([]);
      })
      .catch(() => setOrders([]));
  }, [selectedBatchId]);

  // Sync runner variables whenever selectedFormula changes
  useEffect(() => {
    if (!selectedFormula) return;
    const defs = parseVariablesJson(selectedFormula.variables_json, selectedFormula.expression);
    const nextVals: Record<string, string> = {};
    for (const d of defs) {
      nextVals[d.key] = String(d.defaultValue);
    }
    setVarValues(nextVals);
    setApplyScope(selectedFormula.target_scope);
    setApplyNote(selectedFormula.name);
    setSelectedSkuIds([]);
    setSelectedOrderIds([]);
  }, [selectedFormula]);

  // Keyboard shortcut 'N' -> New Formula
  useEffect(() => {
    function onNew() {
      startCreateFormula();
    }
    window.addEventListener("emxinh:new", onNew);
    return () => window.removeEventListener("emxinh:new", onNew);
  }, []);

  // Auto-sync variable definitions when editing expression
  useEffect(() => {
    if (mode === "run") return;
    const detected = extractVariables(edExpression);
    setEdVars((prev) => {
      const prevMap = new Map(prev.map((v) => [v.key, v]));
      return detected.map(
        (key) =>
          prevMap.get(key) ?? {
            key,
            label: key,
            defaultValue: 0,
          }
      );
    });
  }, [edExpression, mode]);

  function startCreateFormula(prefillExpr?: string) {
    setMode("create");
    setError(null);
    setFeedback(null);
    setEdName("");
    setEdExpression(prefillExpr ?? "round(unit_cost * (1 + margin_pct / 100), -3)");
    setEdDescription("");
    setEdScope("variant_sale_price");
    setEdUnit("₫");
  }

  function startEditFormula(f: CustomFormula) {
    setMode("edit");
    setError(null);
    setFeedback(null);
    setEdName(f.name);
    setEdExpression(f.expression);
    setEdDescription(f.description ?? "");
    setEdScope(f.target_scope);
    setEdUnit(f.unit_label || "₫");
    setEdVars(parseVariablesJson(f.variables_json, f.expression));
  }

  const activeDefs = useMemo(() => {
    if (!selectedFormula) return [];
    return parseVariablesJson(selectedFormula.variables_json, selectedFormula.expression);
  }, [selectedFormula]);

  const numericVars = useMemo(() => {
    const out: Record<string, number> = {};
    for (const def of activeDefs) {
      const raw = (varValues[def.key] ?? "").replace(/,/g, ".");
      const n = Number.parseFloat(raw);
      out[def.key] = Number.isFinite(n) ? n : 0;
    }
    return out;
  }, [activeDefs, varValues]);

  const evalRes = useMemo(() => {
    if (!selectedFormula) return null;
    return evaluateFormula(selectedFormula.expression, numericVars);
  }, [selectedFormula, numericVars]);

  const editorPreview = useMemo(() => {
    if (mode === "run") return null;
    const sampleVars: Record<string, number> = {};
    for (const v of edVars) {
      sampleVars[v.key] = v.defaultValue;
    }
    return evaluateFormula(edExpression, sampleVars);
  }, [mode, edExpression, edVars]);

  const padEval = useMemo(() => evaluateFormula(padExpr, {}), [padExpr]);

  async function handleSaveFormula(e: FormEvent) {
    e.preventDefault();
    if (!edName.trim() || !edExpression.trim()) {
      setError(
        lang === "en"
          ? "Formula name and expression are required."
          : "Vui lòng nhập tên và biểu thức công thức."
      );
      return;
    }
    setSavingFormula(true);
    setError(null);
    setFeedback(null);
    const payload = {
      name: edName.trim(),
      expression: edExpression.trim(),
      description: edDescription.trim() || null,
      target_scope: edScope,
      unit_label: edUnit.trim() || "₫",
      variables_json: JSON.stringify(edVars),
    };
    try {
      let saved: CustomFormula;
      if (mode === "edit" && selectedFormula) {
        saved = await updateFormula(selectedFormula.id, payload);
        setFeedback(lang === "en" ? "Formula updated." : "Đã cập nhật công thức.");
      } else {
        saved = await createFormula(payload);
        setFeedback(lang === "en" ? "Formula created." : "Đã lưu công thức mới.");
      }
      setMode("run");
      await loadFormulas(saved.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSavingFormula(false);
    }
  }

  async function handleDeleteFormula(f: CustomFormula) {
    setError(null);
    setFeedback(null);
    try {
      await deleteFormula(f.id);
      setFeedback(lang === "en" ? "Formula deleted." : "Đã xoá công thức.");
      setMode("run");
      await loadFormulas();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  async function handleApplyResult(overrideValue?: number, overrideScope?: FormulaTargetScope) {
    const scope = overrideScope ?? applyScope;
    const val = overrideValue ?? (evalRes && evalRes.ok ? evalRes.value : null);
    if (val == null) return;

    const rounded = Math.round(val);
    if (rounded < 0) {
      setError(lang === "en" ? "Cannot apply a negative value." : "Không thể áp dụng giá trị âm.");
      return;
    }

    let targetIds: number[] = [];
    if (scope === "variant_sale_price") {
      targetIds = selectedSkuIds;
    } else if (scope === "order_payment_fee" || scope === "order_transit_shipping") {
      targetIds = selectedOrderIds;
    }

    setApplying(true);
    setError(null);
    setFeedback(null);
    try {
      const affected = await applyFormulaResult({
        target_scope: scope,
        result_value: rounded,
        target_ids: targetIds,
        note: applyNote.trim() || selectedFormula?.name || null,
      });

      if (scope === "variant_sale_price") {
        setFeedback(
          lang === "en"
            ? `Updated retail sale price (${formatVnd(rounded)}) for ${affected} SKU(s).`
            : `Đã cập nhật giá bán ${formatVnd(rounded)} cho ${affected} biến thể SKU.`
        );
        const refreshed = await listInventory("", "all");
        setInventoryItems(refreshed.items);
      } else if (scope === "order_payment_fee" || scope === "order_transit_shipping") {
        setFeedback(
          lang === "en"
            ? `Applied ${formatVnd(rounded)} to ${affected} shop order(s) and recalculated costs.`
            : `Đã áp dụng ${formatVnd(rounded)} cho ${affected} đơn shop và tự động tính lại giá vốn.`
        );
        if (selectedBatchId) {
          const refreshedOrders = await listOrdersByBatch(selectedBatchId);
          setOrders(refreshedOrders);
        }
      } else if (scope === "cashflow_expense" || scope === "cashflow_income") {
        setFeedback(
          lang === "en"
            ? `Recorded ${formatVnd(rounded)} into Cashflow Ledger.`
            : `Đã ghi ${formatVnd(rounded)} vào Sổ thu chi.`
        );
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setApplying(false);
    }
  }

  function handleCopy(value: number) {
    void navigator.clipboard.writeText(String(Math.round(value * 1000) / 1000));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function pullSkuIntoVariables(item: InventoryItem) {
    if (!item.last_unit_cost_vnd) return;
    setVarValues((prev) => {
      const next = { ...prev };
      if ("unit_cost" in next) {
        next.unit_cost = String(item.last_unit_cost_vnd);
      } else if (activeDefs.length > 0) {
        next[activeDefs[0].key] = String(item.last_unit_cost_vnd);
      }
      return next;
    });
  }

  function pullOrderIntoVariables(order: PurchaseOrder) {
    setVarValues((prev) => {
      const next = { ...prev };
      if ("paid_vnd" in next) next.paid_vnd = String(order.paid_vnd);
      if ("weight_kg" in next && order.weight_g) {
        next.weight_kg = String(Number((order.weight_g / 1000).toFixed(3)));
      }
      return next;
    });
  }

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return inventoryItems;
    return inventoryItems.filter(
      (i) =>
        i.product_name.toLowerCase().includes(q) ||
        i.color.toLowerCase().includes(q) ||
        i.size.toLowerCase().includes(q) ||
        (i.sku_code ?? "").toLowerCase().includes(q)
    );
  }, [inventoryItems, skuSearch]);

  const currentScopeMeta =
    SCOPE_META.find((s) => s.id === applyScope) ?? SCOPE_META[SCOPE_META.length - 1];

  return (
    <div className="space-y-4">
      <PageHeader
        title={lang === "en" ? "Calculator & Custom Formulas" : "Máy tính & Công thức tuỳ biến"}
        subtitle={
          lang === "en"
            ? "Central calculation hub for custom pricing formulas, quick math, and live import-batch Excel column formulas."
            : "Trung tâm quản lý toàn bộ công thức định giá, máy tính nhanh và công thức tự tính của bảng nhập hàng."
        }
        backAction={
          returnBatchId != null && onNavigate ? (
            <button
              type="button"
              onClick={() => {
                setCached("batches:initial_batch_id", returnBatchId);
                setCached("batches:initial_orders_mode", "excel");
                onNavigate("batches", "warehouse");
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>
                {lang === "en"
                  ? "Back to import batch Excel sheet"
                  : "Quay lại bảng Excel đợt nhập hàng"}
              </span>
            </button>
          ) : undefined
        }
        actions={
          <>
            <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setWorkspaceMode("custom")}
                className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 font-medium transition-all ${
                  workspaceMode === "custom"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <Calculator className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  {lang === "en" ? "Custom & Pad" : "Công thức & Máy tính"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode("batch_sheet")}
                className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 font-medium transition-all ${
                  workspaceMode === "batch_sheet"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <TableProperties className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  {lang === "en"
                    ? `Batch Sheet (${EXCEL_FORMULA_SPECS.length})`
                    : `Bảng nhập (${EXCEL_FORMULA_SPECS.length})`}
                </span>
              </button>
            </div>

            {workspaceMode === "custom" && (
              <button
                type="button"
                onClick={() => startCreateFormula()}
                className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{lang === "en" ? "New formula" : "Tạo công thức"}</span>
              </button>
            )}
          </>
        }
      />

      {error && <AlertBanner tone="error">{error}</AlertBanner>}
      {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

      {workspaceMode === "batch_sheet" ? (
        <BatchFormulasPanel
          initialFormulaKey={initialBatchFormulaKey}
          onSavedNotice={(msg) => setFeedback(msg)}
        />
      ) : (
      /* Main 2-column workspace */
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN: Saved Formulas + Quick Pad */}
        <div className="space-y-3 lg:col-span-5">
          <div className="inline-flex h-9 w-full items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setLeftTab("formulas")}
              className={`flex h-full flex-1 items-center justify-center rounded-lg px-3 font-medium transition-all ${
                leftTab === "formulas"
                  ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {lang === "en" ? `Saved Formulas (${formulas.length})` : `Công thức đã lưu (${formulas.length})`}
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("pad")}
              className={`flex h-full flex-1 items-center justify-center rounded-lg px-3 font-medium transition-all ${
                leftTab === "pad"
                  ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {lang === "en" ? "Quick Calculator" : "Máy tính nhanh"}
            </button>
          </div>

          {leftTab === "formulas" ? (
            <div className="space-y-2">
              {loading ? (
                <div className="rounded-xl border border-border bg-surface p-6 text-center text-xs text-muted">
                  {lang === "en" ? "Loading formulas..." : "Đang tải công thức..."}
                </div>
              ) : formulas.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-strong bg-surface p-6 text-center text-xs text-muted">
                  {lang === "en"
                    ? "No formulas yet. Click 'New formula' to create one."
                    : "Chưa có công thức nào. Bấm 'Tạo công thức mới' để bắt đầu."}
                </div>
              ) : (
                formulas.map((f) => {
                  const selected = f.id === selectedId && mode !== "create";
                  const scopeInfo = SCOPE_META.find((s) => s.id === f.target_scope);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(f.id);
                        setMode("run");
                        setError(null);
                        setFeedback(null);
                      }}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "atelier-sheet border-accent-soft bg-surface ring-1 ring-accent-soft"
                          : "border-border/80 bg-surface/85 hover:border-border-strong hover:bg-surface"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold text-foreground">
                          {f.name}
                        </p>
                        <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
                          {scopeInfo ? (lang === "en" ? scopeInfo.en : scopeInfo.vi) : f.target_scope}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate rounded-md bg-surface-subtle px-2 py-1 font-mono text-[11px] text-subtle">
                        {f.expression}
                      </p>
                      {f.description && (
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-muted">
                          {f.description}
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            /* Quick Scratchpad Calculator */
            <div className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5">
              <div className="flex flex-col gap-1.5">
                <span className="h-4 text-xs font-medium text-subtle">
                  {lang === "en" ? "Expression" : "Nhập phép tính tự do"}
                </span>
                <input
                  type="text"
                  value={padExpr}
                  onChange={(e) => setPadExpr(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && padEval.ok) {
                      setPadHistory((h) => [{ expr: padExpr, result: padEval.value }, ...h].slice(0, 8));
                    }
                  }}
                  placeholder="(120000 + 35000) * 1.4"
                  className="h-10 w-full rounded-md border border-border-strong bg-surface px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                />
              </div>

              <div className="mt-3 flex items-center justify-between rounded-lg border border-border bg-surface-subtle px-3.5 py-3">
                <span className="text-xs text-muted">
                  {lang === "en" ? "Result" : "Kết quả"}
                </span>
                {padEval.ok ? (
                  <span className="text-lg font-semibold text-foreground tabular-nums">
                    {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 }).format(padEval.value)}
                  </span>
                ) : (
                  <span className="text-xs text-rose-600 dark:text-rose-400">{padEval.error}</span>
                )}
              </div>

              {/* Compact Keypad */}
              <div className="mt-3 grid grid-cols-4 gap-1.5 font-mono text-xs">
                {["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "0", ".", "(", "+"].map(
                  (k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setPadExpr((p) => `${p}${k}`)}
                      className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface-subtle font-semibold text-foreground transition-colors hover:bg-surface-hover"
                    >
                      {k}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setPadExpr((p) => `${p})`)}
                  className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface-subtle font-semibold text-foreground transition-colors hover:bg-surface-hover"
                >
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setPadExpr((p) => p.slice(0, -1))}
                  className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface-subtle font-sans text-xs font-medium text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  ⌫
                </button>
                <button
                  type="button"
                  onClick={() => setPadExpr("")}
                  className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface-subtle font-sans text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  C
                </button>
                <button
                  type="button"
                  disabled={!padEval.ok}
                  onClick={() => {
                    if (padEval.ok) {
                      setPadHistory((h) => [{ expr: padExpr, result: padEval.value }, ...h].slice(0, 8));
                    }
                  }}
                  className="btn-accent inline-flex h-9 items-center justify-center rounded-md font-semibold disabled:opacity-40"
                >
                  =
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!padEval.ok}
                  onClick={() => padEval.ok && handleCopy(padEval.value)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {lang === "en" ? "Copy" : "Chép kết quả"}
                </button>
                <button
                  type="button"
                  onClick={() => startCreateFormula(padExpr)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <Sparkles className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                  {lang === "en" ? "Save as formula" : "Lưu thành công thức"}
                </button>
                {padEval.ok && (
                  <button
                    type="button"
                    onClick={() => handleApplyResult(padEval.value, "cashflow_expense")}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                  >
                    <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {lang === "en" ? "Log expense" : "Ghi khoản chi"}
                  </button>
                )}
              </div>

              {padHistory.length > 0 && (
                <div className="mt-4 border-t border-border pt-3">
                  <p className="mb-1.5 text-[11px] font-semibold text-muted">
                    {lang === "en" ? "Session history" : "Lịch sử tính phiên này"}
                  </p>
                  <ul className="space-y-1">
                    {padHistory.map((item, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => setPadExpr(item.expr)}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left font-mono text-[11px] hover:bg-surface-hover"
                        >
                          <span className="truncate text-muted">{item.expr}</span>
                          <span className="ml-2 shrink-0 font-semibold text-foreground tabular-nums">
                            = {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(item.result)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Runner / Editor + Apply Panel */}
        <div className="space-y-4 lg:col-span-7">
          {mode === "create" || mode === "edit" ? (
            /* FORMULA BUILDER / EDITOR */
            <form
              onSubmit={handleSaveFormula}
              className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5"
            >
              <div className="mb-4 flex items-center justify-between border-b border-border/80 pb-3.5">
                <h3 className="font-display text-[16px] font-medium text-foreground">
                  {mode === "edit"
                    ? lang === "en"
                      ? "Edit Formula"
                      : "Chỉnh sửa công thức"
                    : lang === "en"
                      ? "Create Custom Formula"
                      : "Tạo công thức mới"}
                </h3>
                {selectedFormula && (
                  <button
                    type="button"
                    onClick={() => setMode("run")}
                    className="text-xs text-muted hover:text-foreground"
                  >
                    {lang === "en" ? "Back to runner" : "Quay lại chạy công thức"}
                  </button>
                )}
              </div>

              {mode === "create" && (
                <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-subtle/60 px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                    <Sparkles className="h-3 w-3 text-accent" strokeWidth={1.75} />
                    {lang === "en" ? "Quick presets:" : "Mẫu nhanh:"}
                  </span>
                  {FORMULA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setEdName(lang === "en" ? preset.labelEn : preset.labelVi);
                        setEdDescription(lang === "en" ? preset.descEn : preset.descVi);
                        setEdExpression(preset.expression);
                        setEdScope(preset.scope);
                        setEdUnit(preset.unit);
                        setEdVars(preset.vars);
                      }}
                      className="inline-flex h-6 items-center rounded-md border border-border-strong bg-surface px-2 text-[11px] font-medium text-subtle transition-colors hover:border-accent-soft hover:bg-accent-soft hover:text-accent"
                    >
                      {lang === "en" ? preset.labelEn : preset.labelVi}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="h-4 font-medium text-subtle">
                    {lang === "en" ? "Formula name" : "Tên công thức"}
                  </span>
                  <input
                    type="text"
                    required
                    value={edName}
                    onChange={(e) => setEdName(e.target.value)}
                    placeholder={lang === "en" ? "e.g., Retail Markup" : "VD: Định giá bán +45%"}
                    className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2 flex flex-col gap-1.5 text-xs">
                    <span className="h-4 font-medium text-subtle">
                      {lang === "en" ? "Default target" : "Mặc định áp dụng vào"}
                    </span>
                    <Select
                      value={edScope}
                      onChange={(e) => setEdScope(e.target.value as FormulaTargetScope)}
                    >
                      {SCOPE_META.map((s) => (
                        <option key={s.id} value={s.id}>
                          {lang === "en" ? s.en : s.vi}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5 text-xs">
                    <span className="h-4 font-medium text-subtle">
                      {lang === "en" ? "Unit" : "Đơn vị"}
                    </span>
                    <input
                      type="text"
                      value={edUnit}
                      onChange={(e) => setEdUnit(e.target.value)}
                      placeholder="₫"
                      className="h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-xs text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-subtle">
                    {lang === "en" ? "Formula expression" : "Biểu thức công thức"}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_FUNCTIONS.map((fn) => (
                      <button
                        key={fn.label}
                        type="button"
                        onClick={() => setEdExpression((cur) => `${cur} ${fn.insert}`.trim())}
                        className="rounded-md border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-subtle transition-colors hover:border-accent-soft hover:text-accent"
                      >
                        {fn.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={2}
                  required
                  value={edExpression}
                  onChange={(e) => setEdExpression(e.target.value)}
                  placeholder="round(unit_cost * (1 + margin_pct / 100), -3)"
                  className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 font-mono text-xs text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                />
                {editorPreview && (
                  <p
                    className={`text-[11px] ${
                      editorPreview.ok
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {editorPreview.ok
                      ? `${lang === "en" ? "Preview with defaults" : "Thử tính với giá trị mặc định"}: ${formatFormulaOutput(editorPreview.value, edUnit)}`
                      : editorPreview.error}
                  </p>
                )}
              </div>

              {/* Auto-detected Variables Editor */}
              {edVars.length > 0 && (
                <div className="mt-4 rounded-lg border border-border bg-surface-subtle p-3">
                  <p className="mb-2 text-[11px] font-semibold text-subtle">
                    {lang === "en"
                      ? `Detected variables (${edVars.length}) — customize labels & defaults:`
                      : `Các biến tự nhận diện (${edVars.length}) — đặt nhãn hiển thị & giá trị mặc định:`}
                  </p>
                  <div className="space-y-2">
                    {edVars.map((v, idx) => (
                      <div key={v.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <code className="col-span-3 flex h-8 items-center truncate rounded-md border border-border bg-surface px-2.5 font-mono text-[11px] text-accent">
                          {v.key}
                        </code>
                        <input
                          type="text"
                          value={v.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEdVars((arr) =>
                              arr.map((item, i) => (i === idx ? { ...item, label: val } : item))
                            );
                          }}
                          placeholder={lang === "en" ? "Display label" : "Nhãn hiển thị"}
                          className="col-span-6 h-8 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-foreground outline-none focus:border-accent"
                        />
                        <input
                          type="number"
                          step="any"
                          value={v.defaultValue}
                          onChange={(e) => {
                            const n = Number.parseFloat(e.target.value);
                            setEdVars((arr) =>
                              arr.map((item, i) =>
                                i === idx ? { ...item, defaultValue: Number.isFinite(n) ? n : 0 } : item
                              )
                            );
                          }}
                          className="col-span-3 h-8 rounded-md border border-border-strong bg-surface px-2.5 font-mono text-xs text-foreground outline-none focus:border-accent"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-3.5 flex flex-col gap-1.5 text-xs">
                <span className="h-4 font-medium text-subtle">
                  {lang === "en" ? "Description (optional)" : "Ghi chú cách dùng (tuỳ chọn)"}
                </span>
                <input
                  type="text"
                  value={edDescription}
                  onChange={(e) => setEdDescription(e.target.value)}
                  className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3.5">
                <button
                  type="button"
                  onClick={() => setMode("run")}
                  className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                >
                  {lang === "en" ? "Cancel" : "Huỷ"}
                </button>
                <button
                  type="submit"
                  disabled={savingFormula || (editorPreview != null && !editorPreview.ok)}
                  className="btn-accent inline-flex h-8 items-center rounded-md px-3.5 text-xs font-medium disabled:opacity-40"
                >
                  {savingFormula
                    ? lang === "en"
                      ? "Saving..."
                      : "Đang lưu..."
                    : lang === "en"
                      ? "Save formula"
                      : "Lưu công thức"}
                </button>
              </div>
            </form>
          ) : selectedFormula ? (
            <>
              {/* RUNNER CARD */}
              <div className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/80 pb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <Calculator className="h-4 w-4 text-accent" strokeWidth={1.75} />
                      <h3 className="font-display text-[17px] font-medium text-foreground">
                        {selectedFormula.name}
                      </h3>
                    </div>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {selectedFormula.expression}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditFormula(selectedFormula)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {lang === "en" ? "Edit" : "Sửa"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteFormula(selectedFormula)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border-strong bg-surface text-muted transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      title={lang === "en" ? "Delete formula" : "Xoá công thức"}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                {/* Variable inputs */}
                {activeDefs.length > 0 && (
                  <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {activeDefs.map((def) => (
                      <div key={def.key} className="flex flex-col gap-1.5 text-xs">
                        <span className="flex h-4 items-center justify-between font-medium text-subtle">
                          <span>{def.label}</span>
                          <code className="font-mono text-[10.5px] text-muted">{def.key}</code>
                        </span>
                        <input
                          type="number"
                          step="any"
                          value={varValues[def.key] ?? ""}
                          onChange={(e) =>
                            setVarValues((prev) => ({ ...prev, [def.key]: e.target.value }))
                          }
                          className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Result Banner */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-soft bg-accent-soft/60 px-4 py-3.5">
                  <div>
                    <p className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "Calculated Result" : "Kết quả tính toán"}
                    </p>
                    {evalRes?.ok ? (
                      <p className="mt-0.5 text-2xl font-bold tracking-tight text-accent tabular-nums">
                        {formatFormulaOutput(evalRes.value, selectedFormula.unit_label)}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-400">
                        {evalRes?.error}
                      </p>
                    )}
                  </div>
                  {evalRes?.ok && (
                    <button
                      type="button"
                      onClick={() => handleCopy(evalRes.value)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                      <span>{copied ? (lang === "en" ? "Copied" : "Đã chép") : lang === "en" ? "Copy" : "Sao chép"}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* APPLY TO TARGET PANEL */}
              <div className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Play className="h-4 w-4 text-accent" strokeWidth={1.75} />
                    <h4 className="font-display text-[16px] font-medium text-foreground">
                      {lang === "en" ? "Apply Result Directly" : "Áp dụng kết quả vào đâu"}
                    </h4>
                  </div>
                  <div className="w-56">
                    <Select
                      uiSize="sm"
                      value={applyScope}
                      onChange={(e) => setApplyScope(e.target.value as FormulaTargetScope)}
                    >
                      {SCOPE_META.map((s) => (
                        <option key={s.id} value={s.id}>
                          {lang === "en" ? s.en : s.vi}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {lang === "en" ? currentScopeMeta.hintEn : currentScopeMeta.hintVi}
                </p>

                {/* Target: Variant Sale Price */}
                {applyScope === "variant_sale_price" && (
                  <div className="mt-3 space-y-2.5">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                        strokeWidth={1.75}
                      />
                      <input
                        type="text"
                        value={skuSearch}
                        onChange={(e) => setSkuSearch(e.target.value)}
                        placeholder={
                          lang === "en" ? "Search SKU, product name..." : "Tìm sản phẩm, màu, size..."
                        }
                        className="h-8 w-full rounded-md border border-border-strong bg-surface pl-8 pr-3 text-xs text-foreground outline-none focus:border-accent"
                      />
                    </div>

                    <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-xl border border-border">
                      {filteredSkus.length === 0 ? (
                        <p className="p-4 text-center text-xs text-muted">
                          {lang === "en" ? "No SKUs found." : "Không tìm thấy biến thể SKU nào."}
                        </p>
                      ) : (
                        filteredSkus.slice(0, 60).map((sku) => {
                          const checked = selectedSkuIds.includes(sku.variant_id);
                          return (
                            <div
                              key={sku.variant_id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-hover"
                            >
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedSkuIds((prev) =>
                                      checked
                                        ? prev.filter((id) => id !== sku.variant_id)
                                        : [...prev, sku.variant_id]
                                    )
                                  }
                                  className="rounded border-border-strong"
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-foreground">
                                    {sku.product_name}{" "}
                                    <span className="font-normal text-muted">
                                      ({sku.color} / {sku.size})
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-muted tabular-nums">
                                    {lang === "en" ? "Cost" : "Vốn"}: {formatVnd(sku.last_unit_cost_vnd)} ·{" "}
                                    {lang === "en" ? "Current price" : "Giá bán hiện tại"}:{" "}
                                    {formatVnd(sku.default_sale_price_vnd)}
                                  </p>
                                </div>
                              </label>
                              {sku.last_unit_cost_vnd != null && sku.last_unit_cost_vnd > 0 && (
                                <button
                                  type="button"
                                  onClick={() => pullSkuIntoVariables(sku)}
                                  className="shrink-0 rounded-md border border-border px-2 py-1 text-[10.5px] font-medium text-subtle hover:border-accent-soft hover:text-accent"
                                >
                                  {lang === "en" ? "Load cost" : "Lấy giá vốn"}
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-muted">
                        {lang === "en"
                          ? `Selected: ${selectedSkuIds.length} SKU(s)`
                          : `Đã chọn: ${selectedSkuIds.length} SKU`}
                      </span>
                      <button
                        type="button"
                        disabled={applying || !evalRes?.ok || selectedSkuIds.length === 0}
                        onClick={() => handleApplyResult()}
                        className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>
                          {lang === "en"
                            ? `Apply price to ${selectedSkuIds.length} SKU(s)`
                            : `Áp dụng giá bán cho ${selectedSkuIds.length} SKU`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Target: Order Payment Fee or Transit Shipping */}
                {(applyScope === "order_payment_fee" ||
                  applyScope === "order_transit_shipping") && (
                  <div className="mt-3 space-y-2.5">
                    <Select
                      uiSize="sm"
                      value={selectedBatchId ?? ""}
                      onChange={(e) => setSelectedBatchId(Number(e.target.value) || null)}
                    >
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batch_code} {b.sub_batch ? `(${b.sub_batch})` : ""} — {b.order_count}{" "}
                          {lang === "en" ? "orders" : "đơn"}
                        </option>
                      ))}
                    </Select>

                    <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-xl border border-border">
                      {orders.length === 0 ? (
                        <p className="p-4 text-center text-xs text-muted">
                          {lang === "en" ? "No orders in this batch." : "Đợt nhập này chưa có đơn shop."}
                        </p>
                      ) : (
                        orders.map((ord) => {
                          const checked = selectedOrderIds.includes(ord.id);
                          return (
                            <div
                              key={ord.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-hover"
                            >
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedOrderIds((prev) =>
                                      checked
                                        ? prev.filter((id) => id !== ord.id)
                                        : [...prev, ord.id]
                                    )
                                  }
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-foreground">
                                    {ord.shop_name || ord.shop_order_code || `Đơn #${ord.id}`}
                                  </p>
                                  <p className="text-[11px] text-muted tabular-nums">
                                    {lang === "en" ? "Paid" : "Trả"}: {formatVnd(ord.paid_vnd)} ·{" "}
                                    {lang === "en" ? "Fee" : "Phí"}: {formatVnd(ord.payment_fee_vnd)} ·{" "}
                                    Ship: {formatVnd(ord.transit_shipping_vnd)} ·{" "}
                                    {formatKgFromGrams(ord.weight_g)}
                                  </p>
                                </div>
                              </label>
                              <button
                                type="button"
                                onClick={() => pullOrderIntoVariables(ord)}
                                className="shrink-0 rounded-md border border-border px-2 py-1 text-[10.5px] font-medium text-subtle hover:border-accent-soft hover:text-accent"
                              >
                                {lang === "en" ? "Load data" : "Lấy số đơn"}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-muted">
                        {lang === "en"
                          ? `Selected: ${selectedOrderIds.length} order(s)`
                          : `Đã chọn: ${selectedOrderIds.length} đơn shop`}
                      </span>
                      <button
                        type="button"
                        disabled={applying || !evalRes?.ok || selectedOrderIds.length === 0}
                        onClick={() => handleApplyResult()}
                        className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>
                          {lang === "en"
                            ? `Apply to ${selectedOrderIds.length} order(s)`
                            : `Áp dụng vào ${selectedOrderIds.length} đơn`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Target: Cashflow Expense / Income */}
                {(applyScope === "cashflow_expense" || applyScope === "cashflow_income") && (
                  <div className="mt-3 flex flex-wrap items-end gap-2.5">
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
                      <span className="h-4 font-medium text-subtle">
                        {lang === "en" ? "Cashflow note" : "Diễn giải ghi vào sổ thu chi"}
                      </span>
                      <input
                        type="text"
                        value={applyNote}
                        onChange={(e) => setApplyNote(e.target.value)}
                        className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={applying || !evalRes?.ok}
                      onClick={() => handleApplyResult()}
                      className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>
                        {applyScope === "cashflow_income"
                          ? lang === "en"
                            ? "Record income"
                            : "Ghi Khoản Thu"
                          : lang === "en"
                            ? "Record expense"
                            : "Ghi Khoản Chi"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-border-strong bg-surface p-10 text-center text-xs text-muted">
              {lang === "en"
                ? "Select a saved formula on the left or create a new one."
                : "Chọn một công thức bên trái hoặc tạo công thức mới."}
            </div>
          )}
        </div>
      </div>
      )}

      <ConfirmDialog
        open={pendingDeleteFormula != null}
        onClose={() => setPendingDeleteFormula(null)}
        onConfirm={async () => {
          if (!pendingDeleteFormula) return;
          const f = pendingDeleteFormula;
          setPendingDeleteFormula(null);
          await handleDeleteFormula(f);
        }}
        title={lang === "en" ? "Delete formula?" : "Xoá công thức?"}
        description={
          lang === "en"
            ? `Permanently delete saved formula "${pendingDeleteFormula?.name}"?`
            : `Xoá vĩnh viễn công thức "${pendingDeleteFormula?.name}" khỏi thư viện?`
        }
        confirmLabel={lang === "en" ? "Delete formula" : "Xoá công thức"}
      />
    </div>
  );
}
