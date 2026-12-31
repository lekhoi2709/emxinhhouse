import { invokeCommand } from "@/lib/tauri";

export interface BatchSummary {
  id: number;
  batch_code: string;
  sub_batch: string | null;
  platform: string;
  ordered_at: string | null;
  received_at: string | null;
  description: string | null;
  order_count: number;
  total_paid_vnd: number;
  total_transit_shipping_vnd: number;
  created_at: string;
  updated_at: string;
}

export interface ImportBatch {
  id: number;
  batch_code: string;
  sub_batch: string | null;
  platform: string;
  ordered_at: string | null;
  received_at: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrackingCode {
  id: number;
  batch_id: number;
  tracking_code: string;
  sub_batch: string | null;
  ordered_at: string | null;
  received_at: string | null;
  description: string | null;
  first_kg_fee_cny_fen: number | null;
  extra_kg_fee_cny_fen: number | null;
  other_tax_cny_fen: number | null;
  total_weight_g: number | null;
  total_shipping_cny_fen: number | null;
  total_shipping_vnd: number | null;
  note: string | null;
  created_at: string;
}

export interface BatchDetail {
  batch: ImportBatch;
  tracking_codes: TrackingCode[];
}

export interface BatchOverviewRow {
  batch_id: number;
  tracking_id: number | null;
  batch_code: string;
  sub_batch: string | null;
  tracking_code: string | null;
  description: string | null;
  ordered_at: string | null;
  received_at: string | null;
  platform: string;
  shop_count: number;
  total_item_qty: number;
  total_paid_vnd: number;
  total_payment_fee_vnd: number;
  net_order_cny_fen: number;
  net_paid_vnd: number;
  exchange_rate_base_vnd: number;
  exchange_rate_effective_vnd: number;
  items_gross_cny_fen: number;
  items_gross_vnd: number;
  items_discounted_cny_fen: number;
  items_discounted_vnd: number;
  discount_ship_cny_fen: number;
  discount_voucher_cny_fen: number;
  domestic_shipping_cny_fen: number;
  transit_shipping_cny_fen: number;
  transit_shipping_vnd: number;
}

export interface CreateBatchInput {
  batch_code: string;
  sub_batch?: string | null;
  platform?: string | null;
  ordered_at?: string | null;
  received_at?: string | null;
  description?: string | null;
}

export interface TrackingCodeInput {
  batch_id: number;
  tracking_code: string;
  sub_batch?: string | null;
  ordered_at?: string | null;
  received_at?: string | null;
  description?: string | null;
  first_kg_fee_cny_fen?: number | null;
  extra_kg_fee_cny_fen?: number | null;
  other_tax_cny_fen?: number | null;
  total_weight_g?: number | null;
  total_shipping_cny_fen?: number | null;
  total_shipping_vnd?: number | null;
  note?: string | null;
}

export const listBatches = () => invokeCommand<BatchSummary[]>("list_batches");

export const listBatchOverview = () =>
  invokeCommand<BatchOverviewRow[]>("list_batch_overview");

export const getBatchDetail = (batchId: number) =>
  invokeCommand<BatchDetail>("get_batch_detail", { batchId });

export const createBatch = (input: CreateBatchInput) =>
  invokeCommand<ImportBatch>("create_batch", { input });

export const updateBatch = (batchId: number, input: CreateBatchInput) =>
  invokeCommand<ImportBatch>("update_batch", { batchId, input });

export const deleteBatch = (batchId: number) =>
  invokeCommand<void>("delete_batch", { batchId });

export const addTrackingCode = (input: TrackingCodeInput) =>
  invokeCommand<TrackingCode>("add_tracking_code", { input });

export const updateTrackingCode = (id: number, input: TrackingCodeInput) =>
  invokeCommand<TrackingCode>("update_tracking_code", { id, input });

export const deleteTrackingCode = (id: number) =>
  invokeCommand<void>("delete_tracking_code", { id });
