import { evaluateFormula } from "@/lib/formulaEngine";

export type ExcelFormulaKey =
  | "total_with_transit_vnd"
  | "order_net_cny"
  | "order_net_vnd"
  | "rate_base_vnd"
  | "rate_effective_vnd"
  | "item_gross_vnd"
  | "item_disc_vnd"
  | "unit_cost_orig_vnd"
  | "unit_cost_net_vnd";

export interface ExcelFormulaSpec {
  key: ExcelFormulaKey;
  groupVi: string;
  groupEn: string;
  labelVi: string;
  labelEn: string;
  unit: "vnd" | "cny";
  defaultExpr: string;
  hintVi: string;
  hintEn: string;
}

export const EXCEL_FORMULA_SPECS: ExcelFormulaSpec[] = [
  {
    key: "total_with_transit_vnd",
    groupVi: "Tiền thanh toán",
    groupEn: "Payment",
    labelVi: "Cộng trung chuyển (₫)",
    labelEn: "+ Transit (VND)",
    unit: "vnd",
    defaultExpr: "paid_vnd + transit_ship_vnd",
    hintVi: "Tiền hàng đã trả cộng thêm ship trung chuyển quy đổi VNĐ.",
    hintEn: "Goods paid plus allocated transit shipping in VND.",
  },
  {
    key: "order_net_cny",
    groupVi: "Đơn hàng (sau giảm k phí TT)",
    groupEn: "Order net",
    labelVi: "Đơn hàng gốc (¥)",
    labelEn: "Order net (CNY)",
    unit: "cny",
    defaultExpr: "order_net_cny_default",
    hintVi: "Mặc định = Tổng hàng ¥ − Giảm ship − Voucher + Ship nội địa + Ship TC.",
    hintEn: "Default = Order gross ¥ − Ship disc − Voucher + Domestic + Transit.",
  },
  {
    key: "order_net_vnd",
    groupVi: "Đơn hàng (sau giảm k phí TT)",
    groupEn: "Order net",
    labelVi: "Đơn hàng quy đổi (₫)",
    labelEn: "Order net (VND)",
    unit: "vnd",
    defaultExpr: "paid_vnd - fx_fee_vnd",
    hintVi: "Tiền thanh toán VNĐ trừ phí chuyển đổi ngoại tệ.",
    hintEn: "Paid VND minus foreign exchange payment fee.",
  },
  {
    key: "rate_base_vnd",
    groupVi: "Tỷ giá",
    groupEn: "Exchange rate",
    labelVi: "Tỷ giá không tính phí CĐ (₫/¥)",
    labelEn: "Base rate excl. FX fee",
    unit: "vnd",
    defaultExpr: "if(order_net_cny > 0, round(order_net_vnd / order_net_cny), 0)",
    hintVi: "Đơn hàng quy đổi (₫) chia cho Đơn hàng gốc (¥).",
    hintEn: "Order net VND divided by Order net CNY.",
  },
  {
    key: "rate_effective_vnd",
    groupVi: "Tỷ giá",
    groupEn: "Exchange rate",
    labelVi: "Tỷ giá trên tiền thực trả (₫/¥)",
    labelEn: "Effective rate on actual paid",
    unit: "vnd",
    defaultExpr: "if(order_net_cny > 0, round(total_with_transit_vnd / order_net_cny), 0)",
    hintVi: "Tổng tiền thực trả (gồm phí TT & ship TC) chia cho Đơn hàng gốc (¥).",
    hintEn: "Total paid incl. FX & transit divided by Order net CNY.",
  },
  {
    key: "item_gross_vnd",
    groupVi: "Giá quần áo",
    groupEn: "Item price",
    labelVi: "Giá gốc quy đổi (₫)",
    labelEn: "List price converted (VND)",
    unit: "vnd",
    defaultExpr: "round(item_gross_cny * rate_base_vnd)",
    hintVi: "Giá quần áo gốc (¥) nhân Tỷ giá không tính phí CĐ.",
    hintEn: "Item gross CNY multiplied by base exchange rate.",
  },
  {
    key: "item_disc_vnd",
    groupVi: "Giá quần áo",
    groupEn: "Item price",
    labelVi: "Sau giảm quy đổi (₫)",
    labelEn: "After-discount converted (VND)",
    unit: "vnd",
    defaultExpr: "round(item_disc_cny * rate_base_vnd)",
    hintVi: "Giá quần áo sau giảm (¥) nhân Tỷ giá không tính phí CĐ.",
    hintEn: "Item after-discount CNY multiplied by base exchange rate.",
  },
  {
    key: "unit_cost_orig_vnd",
    groupVi: "Giá vốn mỗi SP",
    groupEn: "Unit cost",
    labelVi: "Giá vốn gốc / SP (₫)",
    labelEn: "Base unit cost (VND)",
    unit: "vnd",
    defaultExpr:
      "if(unit_cost_orig_default > 0, unit_cost_orig_default, if(qty > 0, round((item_gross_cny / qty) * rate_effective_vnd), 0))",
    hintVi: "Giá vốn gốc mỗi cái theo giá chưa giảm và tỷ giá thực trả.",
    hintEn: "Original unit cost per piece using list price and effective rate.",
  },
  {
    key: "unit_cost_net_vnd",
    groupVi: "Giá vốn mỗi SP",
    groupEn: "Unit cost",
    labelVi: "Giá vốn giảm / thực / SP (₫)",
    labelEn: "Actual unit cost (VND)",
    unit: "vnd",
    defaultExpr:
      "if(unit_cost_net_default > 0, unit_cost_net_default, if(order_qty > 0, round(total_with_transit_vnd / order_qty), 0))",
    hintVi: "Giá vốn thực tế phân bổ cho từng SP sau giảm giá và ship.",
    hintEn: "Allocated actual unit cost per piece after discounts and shipping.",
  },
];

export const FORMULA_VARIABLES_DOC: { name: string; vi: string; en: string }[] = [
  { name: "paid_vnd", vi: "Tiền thanh toán hàng (₫)", en: "Goods paid (VND)" },
  { name: "fx_fee_vnd", vi: "Phí thanh toán / CĐ ngoại tệ (₫)", en: "FX fee (VND)" },
  { name: "transit_ship_vnd", vi: "Ship trung chuyển (₫)", en: "Transit ship (VND)" },
  { name: "transit_ship_cny", vi: "Ship trung chuyển (¥)", en: "Transit ship (CNY)" },
  { name: "dom_ship_cny", vi: "Ship nội địa (¥)", en: "Domestic ship (CNY)" },
  { name: "ship_disc_cny", vi: "Giảm ship (¥)", en: "Ship discount (CNY)" },
  { name: "voucher_cny", vi: "Voucher giảm giá (¥)", en: "Voucher discount (CNY)" },
  { name: "order_gross_cny", vi: "Tổng giá gốc đơn (¥)", en: "Order gross (CNY)" },
  { name: "order_disc_cny", vi: "Tổng sau giảm đơn (¥)", en: "Order after-disc (CNY)" },
  { name: "item_gross_cny", vi: "Giá gốc dòng SP (¥)", en: "Line list price (CNY)" },
  { name: "item_disc_cny", vi: "Giá sau giảm dòng SP (¥)", en: "Line after-disc (CNY)" },
  { name: "qty", vi: "Số lượng dòng SP", en: "Line qty" },
  { name: "order_qty", vi: "Tổng SL cả đơn", en: "Order total qty" },
  { name: "total_with_transit_vnd", vi: "Cột Cộng trung chuyển", en: "Computed +Transit" },
  { name: "order_net_cny", vi: "Cột Đơn hàng gốc (¥)", en: "Computed Order net ¥" },
  { name: "order_net_vnd", vi: "Cột Đơn hàng quy đổi (₫)", en: "Computed Order net ₫" },
  { name: "rate_base_vnd", vi: "Cột Tỷ giá k phí CĐ", en: "Computed Base rate" },
  { name: "rate_effective_vnd", vi: "Cột Tỷ giá thực trả", en: "Computed Effective rate" },
];

const STORAGE_KEY = "emxinhhouse-batch-excel-formulas-v1";

export type ExcelFormulaOverrides = Partial<Record<ExcelFormulaKey, string>>;

export function loadExcelFormulas(): ExcelFormulaOverrides {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed as ExcelFormulaOverrides;
  } catch {
    // ignore
  }
  return {};
}

export function saveExcelFormulas(overrides: ExcelFormulaOverrides): void {
  try {
    if (Object.keys(overrides).length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    }
  } catch {
    // ignore
  }
}

export function getFormulaExpr(
  key: ExcelFormulaKey,
  overrides: ExcelFormulaOverrides
): string {
  const custom = overrides[key]?.trim();
  if (custom) return custom;
  return EXCEL_FORMULA_SPECS.find((s) => s.key === key)?.defaultExpr ?? "0";
}

export interface ExcelRowEvalContext {
  paid_vnd: number;
  fx_fee_vnd: number;
  transit_ship_vnd: number;
  transit_ship_cny: number;
  dom_ship_cny: number;
  ship_disc_cny: number;
  voucher_cny: number;
  order_gross_cny: number;
  order_disc_cny: number;
  order_net_cny_default: number;
  item_gross_cny: number;
  item_disc_cny: number;
  qty: number;
  order_qty: number;
  unit_cost_orig_default: number;
  unit_cost_net_default: number;
}

export interface ExcelRowComputed {
  total_with_transit_vnd: number;
  order_net_cny: number;
  order_net_vnd: number;
  rate_base_vnd: number;
  rate_effective_vnd: number;
  item_gross_vnd: number;
  item_disc_vnd: number;
  unit_cost_orig_vnd: number;
  unit_cost_net_vnd: number;
}

/** Evaluates all 9 calculated batch sheet columns in topological order. */
export function evaluateExcelRow(
  ctx: ExcelRowEvalContext,
  overrides: ExcelFormulaOverrides
): ExcelRowComputed {
  const vars: Record<string, number> = { ...ctx };

  const run = (key: ExcelFormulaKey, fallback: number): number => {
    const expr = getFormulaExpr(key, overrides);
    const res = evaluateFormula(expr, vars);
    const val = res.ok && Number.isFinite(res.value) ? res.value : fallback;
    vars[key] = val;
    return val;
  };

  const total_with_transit_vnd = Math.round(
    run("total_with_transit_vnd", ctx.paid_vnd + ctx.transit_ship_vnd)
  );
  vars.total_with_transit_vnd = total_with_transit_vnd;

  const order_net_cny = run("order_net_cny", ctx.order_net_cny_default);
  vars.order_net_cny = order_net_cny;

  const order_net_vnd = Math.round(
    run("order_net_vnd", ctx.paid_vnd - ctx.fx_fee_vnd)
  );
  vars.order_net_vnd = order_net_vnd;

  const rate_base_vnd = Math.round(
    run(
      "rate_base_vnd",
      order_net_cny > 0 ? Math.round(order_net_vnd / order_net_cny) : 0
    )
  );
  vars.rate_base_vnd = rate_base_vnd;

  const rate_effective_vnd = Math.round(
    run(
      "rate_effective_vnd",
      order_net_cny > 0 ? Math.round(total_with_transit_vnd / order_net_cny) : 0
    )
  );
  vars.rate_effective_vnd = rate_effective_vnd;

  const item_gross_vnd = Math.round(
    run("item_gross_vnd", Math.round(ctx.item_gross_cny * rate_base_vnd))
  );
  vars.item_gross_vnd = item_gross_vnd;

  const item_disc_vnd = Math.round(
    run("item_disc_vnd", Math.round(ctx.item_disc_cny * rate_base_vnd))
  );
  vars.item_disc_vnd = item_disc_vnd;

  const unit_cost_orig_vnd = Math.round(
    run("unit_cost_orig_vnd", ctx.unit_cost_orig_default)
  );
  vars.unit_cost_orig_vnd = unit_cost_orig_vnd;

  const unit_cost_net_vnd = Math.round(
    run("unit_cost_net_vnd", ctx.unit_cost_net_default)
  );
  vars.unit_cost_net_vnd = unit_cost_net_vnd;

  return {
    total_with_transit_vnd,
    order_net_cny,
    order_net_vnd,
    rate_base_vnd,
    rate_effective_vnd,
    item_gross_vnd,
    item_disc_vnd,
    unit_cost_orig_vnd,
    unit_cost_net_vnd,
  };
}
