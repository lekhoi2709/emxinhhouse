import { invokeCommand } from "@/lib/tauri";

export interface PreviewOrderItem {
  product_name: string;
  color: string;
  size: string;
  qty: number;
  unit_price_cny_fen: number;
  unit_discounted_cny_fen: number;
  quality_note: string | null;
  warnings: string[];
}

export interface PreviewOrder {
  include: boolean;
  row_number: number;
  shop_order_code: string | null;
  shop_name: string | null;
  status: string;
  paid_vnd: number;
  payment_fee_vnd: number;
  discount_ship_cny_fen: number;
  discount_voucher_cny_fen: number;
  domestic_shipping_cny_fen: number;
  transit_shipping_cny_fen: number;
  transit_shipping_vnd: number;
  seller_note: string | null;
  items: PreviewOrderItem[];
  warnings: string[];
}

export interface PreviewTrackingMeta {
  tracking_code: string;
  sub_batch: string | null;
  ordered_at: string | null;
  received_at: string | null;
  description: string | null;
  total_weight_g: number | null;
  total_shipping_cny_fen: number | null;
  total_shipping_vnd: number | null;
  first_kg_fee_cny_fen: number | null;
  extra_kg_fee_cny_fen: number | null;
  other_tax_cny_fen: number | null;
}

export interface PreviewBatch {
  include: boolean;
  sheet_name: string;
  batch_code: string;
  platform: string;
  ordered_at: string | null;
  received_at: string | null;
  description: string | null;
  tracking_codes: string[];
  tracking_meta: PreviewTrackingMeta[];
  already_exists: boolean;
  orders: PreviewOrder[];
  warnings: string[];
}

export interface ImportPreview {
  file_name: string;
  file_hash: string;
  template_type: string;
  already_imported: boolean;
  batches: PreviewBatch[];
}

export interface CommitImportInput {
  file_name: string;
  file_hash: string;
  template_type: string;
  batches: PreviewBatch[];
}

export interface ImportCommitResult {
  batches_imported: number;
  orders_imported: number;
  items_imported: number;
  backup_filename: string;
}

export interface ImportLog {
  id: number;
  file_name: string;
  file_hash: string;
  template_type: string;
  batches_imported: number;
  orders_imported: number;
  items_imported: number;
  backup_file: string | null;
  imported_at: string;
}

export interface ExportResult {
  kind: string;
  filename: string;
  path: string;
  row_count: number;
}

export const previewXlsxBytes = (fileName: string, bytes: number[]) =>
  invokeCommand<ImportPreview>("preview_xlsx_bytes", { fileName, bytes });

export const commitXlsxImport = (input: CommitImportInput) =>
  invokeCommand<ImportCommitResult>("commit_xlsx_import", { input });

export const listImportLogs = () =>
  invokeCommand<ImportLog[]>("list_import_logs");

export const exportXlsx = (kind: "inventory" | "sales" | "batches") =>
  invokeCommand<ExportResult>("export_xlsx", { kind });
