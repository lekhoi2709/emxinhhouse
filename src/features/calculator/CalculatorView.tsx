import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { InventoryItem, listInventory } from "@/features/inventory/api";
import { listOrdersByBatch, PurchaseOrder } from "@/features/purchase-orders/api";
import { evaluateFormula, extractVariables } from "@/lib/formulaEngine";
import { extractErrorMessage, formatKgFromGrams, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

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

export function CalculatorView() {
  const { lang } = useI18n();
  const [leftTab, setLeftTab] = useState<"formulas" | "pad">("formulas");
  const [formulas, setFormulas] = useState<CustomFormula[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mode, setMode] = useState<"run" | "edit" | "create">("run");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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
    setLoading(true);
    setError(null);
    try {
      const list = await listFormulas();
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
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
            {lang === "en" ? "Calculator & Custom Formulas" : "Máy tính & Công thức tuỳ biến"}
          </h2>
          <p className="mt-0.5 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {lang === "en"
              ? "Define your own pricing, shipping, or FX formulas and push results directly into SKUs, orders, or cashflow."
              : "Tự viết công thức định giá, tính ship, tính phí ngoại tệ và áp dụng thẳng vào SKU, đơn hàng hoặc sổ thu chi."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => startCreateFormula()}
          className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          <span>{lang === "en" ? "New formula" : "Tạo công thức"}</span>
        </button>
      </header>

      {/* Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{feedback}</span>
        </div>
      )}

      {/* Main 2-column workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Saved Formulas + Quick Pad */}
        <div className="space-y-3 lg:col-span-5">
          <div className="inline-flex w-full rounded-xl border border-[#e3ddd6] bg-[#f5f2ee] p-1 text-xs dark:border-[#2e2a26] dark:bg-[#1a1917]">
            <button
              type="button"
              onClick={() => setLeftTab("formulas")}
              className={`flex-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                leftTab === "formulas"
                  ? "bg-white text-accent shadow-xs dark:bg-[#24221f]"
                  : "text-[#6f6861] dark:text-[#9c948b]"
              }`}
            >
              {lang === "en" ? `Saved Formulas (${formulas.length})` : `Công thức đã lưu (${formulas.length})`}
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("pad")}
              className={`flex-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                leftTab === "pad"
                  ? "bg-white text-accent shadow-xs dark:bg-[#24221f]"
                  : "text-[#6f6861] dark:text-[#9c948b]"
              }`}
            >
              {lang === "en" ? "Quick Calculator" : "Máy tính nhanh"}
            </button>
          </div>

          {leftTab === "formulas" ? (
            <div className="space-y-2">
              {loading ? (
                <div className="rounded-2xl border border-[#e7e2dc] bg-white p-6 text-center text-xs text-[#756d65] dark:border-[#2c2925] dark:bg-[#191816]">
                  {lang === "en" ? "Loading formulas..." : "Đang tải công thức..."}
                </div>
              ) : formulas.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#dcd5cd] bg-white p-6 text-center text-xs text-[#756d65] dark:border-[#322e2a] dark:bg-[#191816]">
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
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        selected
                          ? "border-accent-soft bg-white shadow-xs ring-1 ring-accent-soft dark:bg-[#1f1d1a]"
                          : "border-[#e7e2dc] bg-white/80 hover:border-[#d5ccc2] dark:border-[#2c2925] dark:bg-[#191816] dark:hover:border-[#3d3832]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                          {f.name}
                        </p>
                        <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
                          {scopeInfo ? (lang === "en" ? scopeInfo.en : scopeInfo.vi) : f.target_scope}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate rounded-md bg-[#faf8f5] px-2 py-1 font-mono text-[11px] text-[#5e5750] dark:bg-[#131210] dark:text-[#b5aea6]">
                        {f.expression}
                      </p>
                      {f.description && (
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-[#756d65] dark:text-[#9c948b]">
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
            <div className="rounded-2xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2c2925] dark:bg-[#191816]">
              <label className="block text-xs font-medium text-[#5c554e] dark:text-[#b5aea6]">
                {lang === "en" ? "Expression" : "Nhập phép tính tự do"}
              </label>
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
                className="mt-1.5 w-full rounded-xl border border-[#ddd6ce] bg-[#faf9f7] px-3 py-2.5 font-mono text-sm text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
              />

              <div className="mt-3 flex items-center justify-between rounded-xl border border-[#ece7e1] bg-[#faf8f5] px-3.5 py-3 dark:border-[#2c2925] dark:bg-[#141311]">
                <span className="text-xs text-[#756d65] dark:text-[#9c948b]">
                  {lang === "en" ? "Result" : "Kết quả"}
                </span>
                {padEval.ok ? (
                  <span className="text-lg font-semibold text-[#1f1d1b] tabular-nums dark:text-[#f5f2ee]">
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
                      className="rounded-lg border border-[#e3ddd6] bg-[#faf9f7] py-2 font-semibold text-[#2d2926] transition hover:bg-[#efeae4] dark:border-[#322e2a] dark:bg-[#22201d] dark:text-[#ebe6e0] dark:hover:bg-[#2c2925]"
                    >
                      {k}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setPadExpr((p) => `${p})`)}
                  className="rounded-lg border border-[#e3ddd6] bg-[#faf9f7] py-2 font-semibold text-[#2d2926] hover:bg-[#efeae4] dark:border-[#322e2a] dark:bg-[#22201d] dark:text-[#ebe6e0]"
                >
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setPadExpr((p) => p.slice(0, -1))}
                  className="rounded-lg border border-[#e3ddd6] bg-[#faf9f7] py-2 font-sans text-xs font-medium text-[#6f6861] hover:bg-[#efeae4] dark:border-[#322e2a] dark:bg-[#22201d] dark:text-[#b5aea6]"
                >
                  ⌫
                </button>
                <button
                  type="button"
                  onClick={() => setPadExpr("")}
                  className="rounded-lg border border-[#e3ddd6] bg-[#faf9f7] py-2 font-sans text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-[#322e2a] dark:bg-[#22201d] dark:text-rose-400"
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
                  className="btn-accent rounded-lg py-2 font-semibold disabled:opacity-40"
                >
                  =
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!padEval.ok}
                  onClick={() => padEval.ok && handleCopy(padEval.value)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#ddd6ce] px-2.5 py-1.5 text-[11px] font-medium text-[#4a4540] hover:bg-[#f5f2ee] disabled:opacity-40 dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#24221f]"
                >
                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                  {lang === "en" ? "Copy" : "Chép kết quả"}
                </button>
                <button
                  type="button"
                  onClick={() => startCreateFormula(padExpr)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#ddd6ce] px-2.5 py-1.5 text-[11px] font-medium text-[#4a4540] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#24221f]"
                >
                  <Sparkles className="h-3 w-3 text-accent" strokeWidth={1.75} />
                  {lang === "en" ? "Save as formula" : "Lưu thành công thức"}
                </button>
                {padEval.ok && (
                  <button
                    type="button"
                    onClick={() => handleApplyResult(padEval.value, "cashflow_expense")}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#ddd6ce] px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-[#35312c] dark:text-rose-400 dark:hover:bg-rose-950/30"
                  >
                    <Send className="h-3 w-3" strokeWidth={1.75} />
                    {lang === "en" ? "Log expense" : "Ghi khoản chi"}
                  </button>
                )}
              </div>

              {padHistory.length > 0 && (
                <div className="mt-4 border-t border-[#ece7e1] pt-3 dark:border-[#2c2925]">
                  <p className="mb-1.5 text-[11px] font-semibold text-[#756d65] dark:text-[#9c948b]">
                    {lang === "en" ? "Session history" : "Lịch sử tính phiên này"}
                  </p>
                  <ul className="space-y-1">
                    {padHistory.map((item, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => setPadExpr(item.expr)}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left font-mono text-[11px] hover:bg-[#f5f2ee] dark:hover:bg-[#22201d]"
                        >
                          <span className="truncate text-[#6f6861] dark:text-[#9c948b]">{item.expr}</span>
                          <span className="ml-2 shrink-0 font-semibold text-[#1f1d1b] tabular-nums dark:text-[#f5f2ee]">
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
              className="rounded-2xl border border-[#e0d9d0] bg-white p-5 shadow-xs dark:border-[#322e2a] dark:bg-[#191816]"
            >
              <div className="mb-4 flex items-center justify-between border-b border-[#ece7e1] pb-3 dark:border-[#2b2825]">
                <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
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
                    className="text-xs text-[#6f6861] hover:text-[#1f1d1b] dark:text-[#9c948b]"
                  >
                    {lang === "en" ? "Back to runner" : "Quay lại chạy công thức"}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                    {lang === "en" ? "Formula name" : "Tên công thức"}
                  </span>
                  <input
                    type="text"
                    required
                    value={edName}
                    onChange={(e) => setEdName(e.target.value)}
                    placeholder={lang === "en" ? "e.g., Retail Markup" : "VD: Định giá bán +45%"}
                    className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-3 py-2 text-xs text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
                  />
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <label className="col-span-2 space-y-1 text-xs">
                    <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                      {lang === "en" ? "Default target" : "Mặc định áp dụng vào"}
                    </span>
                    <select
                      value={edScope}
                      onChange={(e) => setEdScope(e.target.value as FormulaTargetScope)}
                      className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-2 text-xs text-[#1f1d1b] outline-none dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
                    >
                      {SCOPE_META.map((s) => (
                        <option key={s.id} value={s.id}>
                          {lang === "en" ? s.en : s.vi}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                      {lang === "en" ? "Unit" : "Đơn vị"}
                    </span>
                    <input
                      type="text"
                      value={edUnit}
                      onChange={(e) => setEdUnit(e.target.value)}
                      placeholder="₫"
                      className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-2 text-xs text-[#1f1d1b] outline-none dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
                    />
                  </label>
                </div>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                    {lang === "en" ? "Formula expression" : "Biểu thức công thức"}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_FUNCTIONS.map((fn) => (
                      <button
                        key={fn.label}
                        type="button"
                        onClick={() => setEdExpression((cur) => `${cur} ${fn.insert}`.trim())}
                        className="rounded-md border border-[#e3ddd6] bg-[#faf8f5] px-1.5 py-0.5 font-mono text-[10.5px] text-[#5e5750] hover:border-accent-soft hover:text-accent dark:border-[#322e2a] dark:bg-[#22201d] dark:text-[#b5aea6]"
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
                  className="w-full rounded-xl border border-[#ddd6ce] bg-[#faf9f7] px-3 py-2 font-mono text-xs text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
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
                <div className="mt-4 rounded-xl border border-[#ece7e1] bg-[#faf8f5] p-3 dark:border-[#2c2925] dark:bg-[#141311]">
                  <p className="mb-2 text-[11px] font-semibold text-[#5c554e] dark:text-[#b5aea6]">
                    {lang === "en"
                      ? `Detected variables (${edVars.length}) — customize labels & defaults:`
                      : `Các biến tự nhận diện (${edVars.length}) — đặt nhãn hiển thị & giá trị mặc định:`}
                  </p>
                  <div className="space-y-2">
                    {edVars.map((v, idx) => (
                      <div key={v.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <code className="col-span-3 truncate rounded bg-white px-2 py-1.5 font-mono text-[11px] text-accent dark:bg-[#1d1b18]">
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
                          className="col-span-6 rounded-lg border border-[#ddd6ce] bg-white px-2.5 py-1.5 text-xs text-[#1f1d1b] outline-none dark:border-[#322e2a] dark:bg-[#1a1917] dark:text-[#f5f2ee]"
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
                          className="col-span-3 rounded-lg border border-[#ddd6ce] bg-white px-2.5 py-1.5 font-mono text-xs text-[#1f1d1b] outline-none dark:border-[#322e2a] dark:bg-[#1a1917] dark:text-[#f5f2ee]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <label className="mt-3 block space-y-1 text-xs">
                <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                  {lang === "en" ? "Description (optional)" : "Ghi chú cách dùng (tuỳ chọn)"}
                </span>
                <input
                  type="text"
                  value={edDescription}
                  onChange={(e) => setEdDescription(e.target.value)}
                  className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-3 py-2 text-xs text-[#1f1d1b] outline-none dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
                />
              </label>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode("run")}
                  className="inline-flex h-8 items-center rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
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
              <div className="rounded-2xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2c2925] dark:bg-[#191816]">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#ece7e1] pb-3.5 dark:border-[#2b2825]">
                  <div>
                    <div className="flex items-center gap-2">
                      <Calculator className="h-4 w-4 text-accent" strokeWidth={1.75} />
                      <h3 className="text-base font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                        {selectedFormula.name}
                      </h3>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#6f6861] dark:text-[#9c948b]">
                      {selectedFormula.expression}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditFormula(selectedFormula)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {lang === "en" ? "Edit" : "Sửa"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFormula(selectedFormula)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      title={lang === "en" ? "Delete formula" : "Xoá công thức"}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                {/* Variable inputs */}
                {activeDefs.length > 0 && (
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeDefs.map((def) => (
                      <label key={def.key} className="space-y-1 text-xs">
                        <span className="flex items-center justify-between font-medium text-[#5c554e] dark:text-[#b5aea6]">
                          <span>{def.label}</span>
                          <code className="font-mono text-[10.5px] text-[#9b938a]">{def.key}</code>
                        </span>
                        <input
                          type="number"
                          step="any"
                          value={varValues[def.key] ?? ""}
                          onChange={(e) =>
                            setVarValues((prev) => ({ ...prev, [def.key]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-[#ddd6ce] bg-[#faf9f7] px-3 py-2 font-mono text-sm text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {/* Result Banner */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-soft bg-accent-soft/60 px-4 py-3.5">
                  <div>
                    <p className="text-[11px] font-medium text-[#6f6861] dark:text-[#b5aea6]">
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#ddd6ce] bg-white px-3 py-1.5 text-xs font-medium text-[#3b3632] shadow-xs hover:bg-[#faf8f5] dark:border-[#38332e] dark:bg-[#1e1c19] dark:text-[#e3ddd6]"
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
              <div className="rounded-2xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2c2925] dark:bg-[#191816]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Play className="h-4 w-4 text-accent" strokeWidth={1.75} />
                    <h4 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                      {lang === "en" ? "Apply Result Directly" : "Áp dụng kết quả vào đâu"}
                    </h4>
                  </div>
                  <select
                    value={applyScope}
                    onChange={(e) => setApplyScope(e.target.value as FormulaTargetScope)}
                    className="rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-1.5 text-xs font-medium text-[#1f1d1b] outline-none dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
                  >
                    {SCOPE_META.map((s) => (
                      <option key={s.id} value={s.id}>
                        {lang === "en" ? s.en : s.vi}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="mt-1 text-xs text-[#756d65] dark:text-[#9c948b]">
                  {lang === "en" ? currentScopeMeta.hintEn : currentScopeMeta.hintVi}
                </p>

                {/* Target: Variant Sale Price */}
                {applyScope === "variant_sale_price" && (
                  <div className="mt-3 space-y-2.5">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8c847b]"
                        strokeWidth={1.75}
                      />
                      <input
                        type="text"
                        value={skuSearch}
                        onChange={(e) => setSkuSearch(e.target.value)}
                        placeholder={
                          lang === "en" ? "Search SKU, product name..." : "Tìm sản phẩm, màu, size..."
                        }
                        className="w-full rounded-lg border border-[#e0d9d0] bg-[#faf9f7] py-1.5 pl-8 pr-3 text-xs outline-none dark:border-[#322e2a] dark:bg-[#131210]"
                      />
                    </div>

                    <div className="max-h-52 divide-y divide-[#f1ece6] overflow-y-auto rounded-xl border border-[#ece7e1] dark:divide-[#262320] dark:border-[#2c2925]">
                      {filteredSkus.length === 0 ? (
                        <p className="p-4 text-center text-xs text-[#756d65]">
                          {lang === "en" ? "No SKUs found." : "Không tìm thấy biến thể SKU nào."}
                        </p>
                      ) : (
                        filteredSkus.slice(0, 60).map((sku) => {
                          const checked = selectedSkuIds.includes(sku.variant_id);
                          return (
                            <div
                              key={sku.variant_id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#faf8f5] dark:hover:bg-[#1f1d1a]"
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
                                  className="rounded border-[#cfc6bc]"
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                                    {sku.product_name}{" "}
                                    <span className="font-normal text-[#756d65] dark:text-[#9c948b]">
                                      ({sku.color} / {sku.size})
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-[#8a8279] tabular-nums">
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
                                  className="shrink-0 rounded-md border border-[#e0d9d0] px-2 py-1 text-[10.5px] font-medium text-[#5e5750] hover:border-accent-soft hover:text-accent dark:border-[#322e2a] dark:text-[#b5aea6]"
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
                      <span className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                        {lang === "en"
                          ? `Selected: ${selectedSkuIds.length} SKU(s)`
                          : `Đã chọn: ${selectedSkuIds.length} SKU`}
                      </span>
                      <button
                        type="button"
                        disabled={applying || !evalRes?.ok || selectedSkuIds.length === 0}
                        onClick={() => handleApplyResult()}
                        className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40"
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
                    <select
                      value={selectedBatchId ?? ""}
                      onChange={(e) => setSelectedBatchId(Number(e.target.value) || null)}
                      className="w-full rounded-lg border border-[#e0d9d0] bg-[#faf9f7] px-2.5 py-1.5 text-xs outline-none dark:border-[#322e2a] dark:bg-[#131210]"
                    >
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batch_code} {b.sub_batch ? `(${b.sub_batch})` : ""} — {b.order_count}{" "}
                          {lang === "en" ? "orders" : "đơn"}
                        </option>
                      ))}
                    </select>

                    <div className="max-h-52 divide-y divide-[#f1ece6] overflow-y-auto rounded-xl border border-[#ece7e1] dark:divide-[#262320] dark:border-[#2c2925]">
                      {orders.length === 0 ? (
                        <p className="p-4 text-center text-xs text-[#756d65]">
                          {lang === "en" ? "No orders in this batch." : "Đợt nhập này chưa có đơn shop."}
                        </p>
                      ) : (
                        orders.map((ord) => {
                          const checked = selectedOrderIds.includes(ord.id);
                          return (
                            <div
                              key={ord.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#faf8f5] dark:hover:bg-[#1f1d1a]"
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
                                  <p className="truncate font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                                    {ord.shop_name || ord.shop_order_code || `Đơn #${ord.id}`}
                                  </p>
                                  <p className="text-[11px] text-[#8a8279] tabular-nums">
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
                                className="shrink-0 rounded-md border border-[#e0d9d0] px-2 py-1 text-[10.5px] font-medium text-[#5e5750] hover:border-accent-soft hover:text-accent dark:border-[#322e2a] dark:text-[#b5aea6]"
                              >
                                {lang === "en" ? "Load data" : "Lấy số đơn"}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                        {lang === "en"
                          ? `Selected: ${selectedOrderIds.length} order(s)`
                          : `Đã chọn: ${selectedOrderIds.length} đơn shop`}
                      </span>
                      <button
                        type="button"
                        disabled={applying || !evalRes?.ok || selectedOrderIds.length === 0}
                        onClick={() => handleApplyResult()}
                        className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40"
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
                    <label className="min-w-0 flex-1 space-y-1 text-xs">
                      <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                        {lang === "en" ? "Cashflow note" : "Diễn giải ghi vào sổ thu chi"}
                      </span>
                      <input
                        type="text"
                        value={applyNote}
                        onChange={(e) => setApplyNote(e.target.value)}
                        className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-3 py-2 text-xs outline-none dark:border-[#35312c] dark:bg-[#131210]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={applying || !evalRes?.ok}
                      onClick={() => handleApplyResult()}
                      className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40"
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
            <div className="rounded-2xl border border-dashed border-[#dcd5cd] bg-white p-10 text-center text-xs text-[#756d65] dark:border-[#322e2a] dark:bg-[#191816]">
              {lang === "en"
                ? "Select a saved formula on the left or create a new one."
                : "Chọn một công thức bên trái hoặc tạo công thức mới."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
