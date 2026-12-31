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
  first_kg_fee_cny_fen?: number | null;
  extra_kg_fee_cny_fen?: number | null;
  other_tax_cny_fen?: number | null;
  total_weight_g?: number | null;
  total_shipping_cny_fen?: number | null;
  total_shipping_vnd?: number | null;
  note?: string | null;
}

export const listBatches = () => invokeCommand<BatchSummary[]>("list_batches");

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
