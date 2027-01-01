import { invokeCommand } from "@/lib/tauri";

export interface CashflowEntry {
  id: number;
  entry_type: "income" | "expense";
  category: string;
  amount_vnd: number;
  occurred_at: string;
  note: string | null;
  source: "manual" | "sales_order" | "purchase_order";
  ref_id: number | null;
}

export interface CashflowSummary {
  total_income_vnd: number;
  total_expense_vnd: number;
  net_cashflow_vnd: number;
  sales_income_vnd: number;
  purchase_expense_vnd: number;
  manual_income_vnd: number;
  manual_expense_vnd: number;
}

export interface CashflowResponse {
  entries: CashflowEntry[];
  summary: CashflowSummary;
}

export interface CreateCashflowInput {
  entry_type: "income" | "expense";
  category?: string | null;
  amount_vnd: number;
  occurred_at?: string | null;
  note?: string | null;
}

export const listCashflow = (
  entryTypeFilter: "all" | "income" | "expense" = "all",
  sourceFilter: "all" | "manual" | "sales_order" | "purchase_order" = "all",
  dateFrom?: string | null,
  dateTo?: string | null
) =>
  invokeCommand<CashflowResponse>("list_cashflow", {
    entryTypeFilter,
    sourceFilter,
    dateFrom: dateFrom || null,
    dateTo: dateTo || null,
  });

export const createCashflowEntry = (input: CreateCashflowInput) =>
  invokeCommand<CashflowEntry>("create_cashflow_entry", { input });

export const deleteCashflowEntry = (id: number) =>
  invokeCommand<void>("delete_cashflow_entry", { id });
