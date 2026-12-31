import { invokeCommand } from "@/lib/tauri";

export type FormulaTargetScope =
  | "standalone"
  | "variant_sale_price"
  | "order_payment_fee"
  | "order_transit_shipping"
  | "cashflow_expense"
  | "cashflow_income";

export interface FormulaVariableDef {
  key: string;
  label: string;
  defaultValue: number;
}

export interface CustomFormula {
  id: number;
  name: string;
  expression: string;
  description: string | null;
  target_scope: FormulaTargetScope;
  unit_label: string;
  variables_json: string;
  created_at: string;
  updated_at: string;
}

export interface SaveFormulaInput {
  name: string;
  expression: string;
  description?: string | null;
  target_scope: FormulaTargetScope;
  unit_label?: string | null;
  variables_json: string;
}

export interface ApplyFormulaResultInput {
  target_scope: FormulaTargetScope;
  result_value: number;
  target_ids: number[];
  note?: string | null;
}

export const listFormulas = () => invokeCommand<CustomFormula[]>("list_formulas");

export const createFormula = (input: SaveFormulaInput) =>
  invokeCommand<CustomFormula>("create_formula", { input });

export const updateFormula = (id: number, input: SaveFormulaInput) =>
  invokeCommand<CustomFormula>("update_formula", { id, input });

export const deleteFormula = (id: number) =>
  invokeCommand<void>("delete_formula", { id });

export const applyFormulaResult = (input: ApplyFormulaResultInput) =>
  invokeCommand<number>("apply_formula_result", { input });
