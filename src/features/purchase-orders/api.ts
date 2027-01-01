import { invokeCommand } from "@/lib/tauri";

export interface PurchaseOrder {
  id: number;
  batch_id: number;
  tracking_code_id: number | null;
  shop_order_code: string | null;
  shop_name: string | null;
  status: string;
  paid_vnd: number;
  payment_fee_vnd: number;
  domestic_shipping_cny_fen: number;
  transit_shipping_cny_fen: number;
  transit_shipping_vnd: number;
  weight_g: number | null;
  actual_weight_g: number | null;
  dimensions_cm: string | null;
  weight_share_bps: number | null;
  seller_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderDiscount {
  id: number;
  order_id: number;
  discount_type: string;
  amount_cny_fen: number;
  note: string | null;
}

export interface PurchaseOrderItemView {
  id: number;
  order_id: number;
  variant_id: number;
  product_id: number;
  product_name: string;
  color: string;
  size: string;
  qty: number;
  unit_price_cny_fen: number;
  unit_discounted_cny_fen: number;
  allocated_cost_vnd_original: number | null;
  allocated_cost_vnd_net: number | null;
  item_status: string;
  quality_note: string | null;
}

export interface OrderPricingSummary {
  items_gross_cny_fen: number;
  items_discounted_cny_fen: number;
  total_discount_cny_fen: number;
  net_order_cny_fen: number;
  net_paid_vnd: number;
  total_cost_vnd: number;
  exchange_rate_base_vnd: number;
  exchange_rate_effective_vnd: number;
}

export interface PurchaseOrderDetail {
  order: PurchaseOrder;
  discounts: OrderDiscount[];
  items: PurchaseOrderItemView[];
  pricing: OrderPricingSummary;
}

export interface WeightAllocation {
  order_id: number;
  weight_g: number;
  weight_share_bps: number;
  transit_shipping_cny_fen: number;
  transit_shipping_vnd: number;
}

export interface PurchaseOrderInput {
  batch_id: number;
  tracking_code_id?: number | null;
  shop_order_code?: string | null;
  shop_name?: string | null;
  status?: string | null;
  paid_vnd: number;
  payment_fee_vnd?: number | null;
  domestic_shipping_cny_fen?: number | null;
  transit_shipping_cny_fen?: number | null;
  transit_shipping_vnd?: number | null;
  weight_g?: number | null;
  actual_weight_g?: number | null;
  dimensions_cm?: string | null;
  seller_note?: string | null;
}

export interface BulkOrderRowInput {
  tracking_code_id?: number | null;
  shop_order_code?: string | null;
  shop_name?: string | null;
  status?: string | null;
  paid_vnd: number;
  payment_fee_vnd?: number | null;
  domestic_shipping_cny_fen?: number | null;
  transit_shipping_cny_fen?: number | null;
  transit_shipping_vnd?: number | null;
  voucher_cny_fen?: number | null;
  weight_g?: number | null;
  product_name?: string | null;
  color?: string | null;
  size?: string | null;
  qty?: number | null;
  unit_price_cny_fen?: number | null;
  unit_discounted_cny_fen?: number | null;
  seller_note?: string | null;
}

export interface OrderDiscountInput {
  discount_type: string;
  amount_cny_fen: number;
  note?: string | null;
}

export interface AddOrderItemInput {
  order_id: number;
  variant_id?: number | null;
  product_name?: string | null;
  color?: string | null;
  size?: string | null;
  qty: number;
  unit_price_cny_fen: number;
  unit_discounted_cny_fen?: number | null;
  item_status?: string | null;
  quality_note?: string | null;
}

export interface BulkOrderItemInput {
  product_name: string;
  color?: string | null;
  size?: string | null;
  qty: number;
  unit_price_cny_fen: number;
  unit_discounted_cny_fen?: number | null;
  item_status?: string | null;
  quality_note?: string | null;
}

export interface UpdateOrderItemInput {
  product_id?: number | null;
  product_name?: string | null;
  color?: string | null;
  size?: string | null;
  qty?: number | null;
  unit_price_cny_fen?: number | null;
  unit_discounted_cny_fen?: number | null;
  item_status?: string | null;
  quality_note?: string | null;
}

export const listOrdersByBatch = (batchId: number) =>
  invokeCommand<PurchaseOrder[]>("list_orders_by_batch", { batchId });

export const getOrderDetail = (orderId: number) =>
  invokeCommand<PurchaseOrderDetail>("get_order_detail", { orderId });

export const createPurchaseOrder = (input: PurchaseOrderInput) =>
  invokeCommand<PurchaseOrderDetail>("create_purchase_order", { input });

export const bulkCreatePurchaseOrders = (
  batchId: number,
  rows: BulkOrderRowInput[]
) =>
  invokeCommand<PurchaseOrder[]>("bulk_create_purchase_orders", {
    batchId,
    rows,
  });

export const duplicatePurchaseOrder = (orderId: number) =>
  invokeCommand<PurchaseOrderDetail>("duplicate_purchase_order", { orderId });

export const updatePurchaseOrder = (orderId: number, input: PurchaseOrderInput) =>
  invokeCommand<PurchaseOrderDetail>("update_purchase_order", { orderId, input });

export const deletePurchaseOrder = (orderId: number) =>
  invokeCommand<void>("delete_purchase_order", { orderId });

export const replaceOrderDiscounts = (
  orderId: number,
  discounts: OrderDiscountInput[]
) =>
  invokeCommand<PurchaseOrderDetail>("replace_order_discounts", {
    orderId,
    discounts,
  });

export const addOrderItem = (input: AddOrderItemInput) =>
  invokeCommand<PurchaseOrderDetail>("add_order_item", { input });

export const bulkAddOrderItems = (orderId: number, items: BulkOrderItemInput[]) =>
  invokeCommand<PurchaseOrderDetail>("bulk_add_order_items", {
    orderId,
    items,
  });

export const updateOrderItem = (itemId: number, input: UpdateOrderItemInput) =>
  invokeCommand<PurchaseOrderDetail>("update_order_item", { itemId, input });

export const deleteOrderItem = (itemId: number) =>
  invokeCommand<PurchaseOrderDetail>("delete_order_item", { itemId });

export const recalculateOrderCosts = (orderId: number) =>
  invokeCommand<PurchaseOrderDetail>("recalculate_order_costs", { orderId });

export const allocateTrackingShipping = (trackingCodeId: number) =>
  invokeCommand<WeightAllocation[]>("allocate_tracking_shipping", {
    trackingCodeId,
  });
