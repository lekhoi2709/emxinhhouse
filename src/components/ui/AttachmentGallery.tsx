import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, ImagePlus, Trash2, X, ZoomIn } from "lucide-react";
import {
  AttachmentEntityType,
  AttachmentRecord,
  deleteAttachment,
  listAttachments,
  prepareAttachmentDataUrl,
  readAttachmentDataUrl,
  uploadAttachment,
} from "@/features/attachments/api";
import { extractErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

interface AttachmentGalleryProps {
  entityType: AttachmentEntityType;
  entityId: number;
  title?: string;
  compact?: boolean;
  onChanged?: () => void;
}

export function AttachmentGallery({
  entityType,
  entityId,
  title,
  compact = false,
  onChanged,
}: AttachmentGalleryProps) {
  const { lang } = useI18n();
  const [items, setItems] = useState<AttachmentRecord[]>([]);
  const [previews, setPreviews] = useState<Record<number, string>>({});
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ name: string; url: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await listAttachments(entityType, entityId);
      setItems(list);
      const imageItems = list.filter((a) => (a.mime_type ?? "").startsWith("image/"));
      const loadedEntries = await Promise.all(
        imageItems.map(async (img) => {
          try {
            const url = await readAttachmentDataUrl(img.id);
            return [img.id, url] as const;
          } catch {
            return null;
          }
        })
      );
      const nextPreviews: Record<number, string> = {};
      for (const entry of loadedEntries) {
        if (entry) nextPreviews[entry[0]] = entry[1];
      }
      setPreviews(nextPreviews);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }, [entityType, entityId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        const prepared = await prepareAttachmentDataUrl(file);
        await uploadAttachment({
          entity_type: entityType,
          entity_id: entityId,
          original_name: prepared.fileName,
          mime_type: prepared.mimeType,
          base64_data: prepared.dataUrl,
        });
      }
      await load();
      onChanged?.();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      await deleteAttachment(id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  const label =
    title ??
    (lang === "en" ? "Photos & Receipts (optional)" : "Ảnh & Chứng từ (không bắt buộc)");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted">
          {label} {items.length > 0 ? `(${items.length})` : ""}
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
        >
          <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>
            {uploading
              ? lang === "en"
                ? "Uploading..."
                : "Đang tải..."
              : lang === "en"
                ? "Add photo"
                : "Thêm ảnh"}
          </span>
        </button>
      </div>

      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => {
            const url = previews[item.id];
            const isImg = (item.mime_type ?? "").startsWith("image/");
            const thumbSize = compact ? "h-14 w-14" : "h-20 w-20";
            return (
              <div
                key={item.id}
                className={`group relative overflow-hidden rounded-lg border border-border bg-surface-subtle ${thumbSize}`}
              >
                {isImg && url ? (
                  <button
                    type="button"
                    onClick={() => setLightbox({ name: item.original_name, url })}
                    className="block h-full w-full"
                    title={item.original_name}
                  >
                    <img
                      src={url}
                      alt={item.original_name}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100">
                      <ZoomIn className="h-4 w-4 text-white" strokeWidth={1.75} />
                    </span>
                  </button>
                ) : (
                  <div
                    className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-muted"
                    title={item.original_name}
                  >
                    <FileText className="h-5 w-5" strokeWidth={1.5} />
                    <span className="mt-0.5 w-full truncate text-[9px]">
                      {item.original_name}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  title={lang === "en" ? "Remove" : "Xoá ảnh"}
                  className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded bg-black/65 text-white opacity-0 transition hover:bg-rose-600 group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {lightbox &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
            onMouseDown={() => setLightbox(null)}
          >
            <div
              className="animate-modal-in relative max-h-[88vh] max-w-4xl overflow-hidden rounded-xl border border-border bg-surface p-2 shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center justify-between gap-4 px-2 pt-1 text-xs text-subtle">
                <span className="truncate">{lightbox.name}</span>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
              <img
                src={lightbox.url}
                alt={lightbox.name}
                className="max-h-[78vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
