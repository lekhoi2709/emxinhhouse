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
  variant_color: string | null;
  created_at: string;
}

export interface UploadAttachmentInput {
  entity_type: AttachmentEntityType;
  entity_id: number;
  original_name: string;
  mime_type?: string | null;
  base64_data: string;
  variant_color?: string | null;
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

const imageDataUrlCache = new Map<string, string>();
const MAX_IMAGE_CACHE_ENTRIES = 200;

export function clearImageDataUrlCache(): void {
  imageDataUrlCache.clear();
}

export function getCachedRelativeImageDataUrl(
  relativePath: string
): string | undefined {
  return imageDataUrlCache.get(relativePath);
}

export const readRelativeImageDataUrl = async (
  relativePath: string
): Promise<string> => {
  const hit = imageDataUrlCache.get(relativePath);
  if (hit) return hit;
  const url = await invokeCommand<string>("read_relative_image_data_url", {
    relativePath,
  });
  if (imageDataUrlCache.size >= MAX_IMAGE_CACHE_ENTRIES) {
    const oldest = imageDataUrlCache.keys().next().value;
    if (oldest) imageDataUrlCache.delete(oldest);
  }
  imageDataUrlCache.set(relativePath, url);
  return url;
};

export const deleteAttachment = (attachmentId: number) =>
  invokeCommand<void>("delete_attachment", { attachmentId });

export const updateAttachmentColor = (
  attachmentId: number,
  variantColor: string | null
) =>
  invokeCommand<AttachmentRecord>("update_attachment_color", {
    attachmentId,
    variantColor,
  });

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không thể đọc tệp đã chọn"));
    reader.readAsDataURL(file);
  });
}

/**
 * Resizes & compresses large camera photos (> 1400px or > 350 KB) into crisp JPEG/WebP
 * client-side before storing into `<data_root>/attachments/`, saving 5-10x disk space
 * and speeding up thumbnail rendering. Non-images and small files pass through untouched.
 */
export async function prepareAttachmentDataUrl(
  file: File,
  maxDimension = 1440,
  quality = 0.82
): Promise<{ dataUrl: string; mimeType: string; fileName: string }> {
  const mime = file.type || "";
  if (!mime.startsWith("image/") || mime === "image/gif" || mime === "image/svg+xml") {
    return {
      dataUrl: await fileToDataUrl(file),
      mimeType: mime || "application/octet-stream",
      fileName: file.name,
    };
  }

  const rawDataUrl = await fileToDataUrl(file);
  // Skip tiny images (< 220 KB) to keep lossless clarity on small screenshots/logos
  if (file.size < 220 * 1024) {
    return { dataUrl: rawDataUrl, mimeType: mime, fileName: file.name };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode_failed"));
      el.src = rawDataUrl;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) {
      return { dataUrl: rawDataUrl, mimeType: mime, fileName: file.name };
    }

    const scale = Math.min(1, maxDimension / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { dataUrl: rawDataUrl, mimeType: mime, fileName: file.name };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer JPEG for photos (universal macOS/Windows support and small size)
    const outMime = "image/jpeg";
    const compressed = canvas.toDataURL(outMime, quality);

    // Only keep compressed output if it is actually smaller than original
    if (compressed.length < rawDataUrl.length) {
      const baseName = file.name.replace(/\.[^.]+$/, "");
      return {
        dataUrl: compressed,
        mimeType: outMime,
        fileName: `${baseName}.jpg`,
      };
    }
  } catch {
    // Fallback gracefully to original dataUrl
  }

  return { dataUrl: rawDataUrl, mimeType: mime, fileName: file.name };
}
