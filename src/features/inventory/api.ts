import { invokeCommand } from "@/lib/tauri";

export interface InventoryItem {
  variant_id: number;
  product_id: number;
  product_name: string;
  category: string | null;
  sku_code: string | null;
  color: string;
  size: string;
  stock_qty: number;
  last_unit_cost_vnd: number | null;
  default_sale_price_vnd: number | null;
  inventory_value_vnd: number;
  updated_at: string;
}

export interface InventorySummary {
  total_skus: number;
  total_units: number;
  total_value_vnd: number;
  low_stock_count: number;
  out_of_stock_count: number;
}

export interface InventoryResponse {
  items: InventoryItem[];
  summary: InventorySummary;
}

export interface StockMovementView {
  id: number;
  variant_id: number;
  product_name: string;
  color: string;
  size: string;
  movement_type: string;
  reason: string;
  qty_delta: number;
  unit_cost_vnd: number | null;
  ref_type: string | null;
  ref_id: number | null;
  note: string | null;
  created_at: string;
}

export type StockFilter = "all" | "in_stock" | "low_stock" | "out_of_stock";

export const listInventory = (
  search?: string,
  stockFilter?: StockFilter,
  lowStockThreshold?: number
) =>
  invokeCommand<InventoryResponse>("list_inventory", {
    search: search ?? "",
    stockFilter: stockFilter ?? "all",
    lowStockThreshold: lowStockThreshold ?? null,
  });

export type StockAdjustmentReason =
  | "STOCKTAKE_ADJUST"
  | "RETURN_CUSTOMER"
  | "SAMPLE_LIVE"
  | "DAMAGED";

export interface AdjustStockInput {
  variant_id: number;
  mode: "delta" | "set_exact";
  value: number;
  reason: StockAdjustmentReason;
  note?: string | null;
}

export const listStockMovements = (variantId?: number | null, limit = 100) =>
  invokeCommand<StockMovementView[]>("list_stock_movements", {
    variantId: variantId ?? null,
    limit,
  });

export const adjustStock = (input: AdjustStockInput) =>
  invokeCommand<StockMovementView>("adjust_stock", { input });
