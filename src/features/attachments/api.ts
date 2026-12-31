import { invokeCommand } from "@/lib/tauri";

export type AttachmentEntityType =
  | "batch"
  | "purchase_order"
  | "product"
  | "sales_order";

export interface AttachmentRecord {
  id: number;
  entity_type: AttachmentEntityType;
  entity_id: number;
  relative_path: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface UploadAttachmentInput {
  entity_type: AttachmentEntityType;
  entity_id: number;
  original_name: string;
  mime_type?: string | null;
  base64_data: string;
}

export const listAttachments = (
  entityType: AttachmentEntityType,
  entityId: number
) =>
  invokeCommand<AttachmentRecord[]>("list_attachments", {
    entityType,
    entityId,
  });

export const uploadAttachment = (input: UploadAttachmentInput) =>
  invokeCommand<AttachmentRecord>("upload_attachment", { input });

export const readAttachmentDataUrl = (attachmentId: number) =>
  invokeCommand<string>("read_attachment_data_url", { attachmentId });

export const readRelativeImageDataUrl = (relativePath: string) =>
  invokeCommand<string>("read_relative_image_data_url", { relativePath });

export const deleteAttachment = (attachmentId: number) =>
  invokeCommand<void>("delete_attachment", { attachmentId });

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không thể đọc tệp đã chọn"));
    reader.readAsDataURL(file);
  });
}
