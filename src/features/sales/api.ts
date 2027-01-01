import { invokeCommand } from "@/lib/tauri";

export interface SaleItemInput {
  variant_id: number;
  qty: number;
  unit_sale_price_vnd: number;
}

export interface CreateSaleInput {
  sold_at?: string | null;
  discount_vnd?: number | null;
  customer_id?: number | null;
  promotion_id?: number | null;
  payment_method?: "cash" | "transfer" | "card" | "other" | null;
  note?: string | null;
  items: SaleItemInput[];
}

export interface SaleOrderSummary {
  id: number;
  invoice_code: string | null;
  sold_at: string;
  total_vnd: number;
  discount_vnd: number;
  payment_method: string;
  customer_id: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  promotion_id: number | null;
  promotion_name: string | null;
  note: string | null;
  status: string;
  item_count: number;
  total_qty: number;
  total_cost_vnd: number;
  profit_vnd: number;
  created_at: string;
}

export interface SalesReportSummary {
  order_count: number;
  total_qty: number;
  total_revenue_vnd: number;
  total_cost_vnd: number;
  total_profit_vnd: number;
}

export interface SalesListResponse {
  orders: SaleOrderSummary[];
  summary: SalesReportSummary;
}

export interface SaleOrderItemView {
  id: number;
  sales_order_id: number;
  variant_id: number;
  product_name: string;
  color: string;
  size: string;
  qty: number;
  unit_sale_price_vnd: number;
  unit_cost_vnd_snapshot: number;
  line_total_vnd: number;
  line_cost_vnd: number;
  line_profit_vnd: number;
}

export interface SaleOrderDetail {
  order: SaleOrderSummary;
  items: SaleOrderItemView[];
}

export type SalesStatusFilter = "all" | "completed" | "voided";

export const createSale = (input: CreateSaleInput) =>
  invokeCommand<SaleOrderDetail>("create_sale", { input });

export interface ReturnOrExchangeSaleItemInput {
  sales_order_id: number;
  sale_item_id: number;
  return_qty: number;
  exchange_variant_id?: number | null;
  exchange_unit_price_vnd?: number | null;
  note?: string | null;
}

export const voidSale = (salesOrderId: number, reasonNote?: string | null) =>
  invokeCommand<SaleOrderDetail>("void_sale", {
    salesOrderId,
    reasonNote: reasonNote ?? null,
  });

export const returnOrExchangeSaleItem = (
  input: ReturnOrExchangeSaleItemInput
) => invokeCommand<SaleOrderDetail>("return_or_exchange_sale_item", { input });

export const listSales = (
  statusFilter?: SalesStatusFilter,
  limit = 100,
  dateFrom?: string | null,
  dateTo?: string | null
) =>
  invokeCommand<SalesListResponse>("list_sales", {
    statusFilter: statusFilter ?? "all",
    limit,
    dateFrom: dateFrom || null,
    dateTo: dateTo || null,
  });

export const getSaleDetail = (salesOrderId: number) =>
  invokeCommand<SaleOrderDetail>("get_sale_detail", { salesOrderId });
