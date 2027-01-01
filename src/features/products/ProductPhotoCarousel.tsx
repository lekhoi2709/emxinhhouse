import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import {
  AttachmentRecord,
  deleteAttachment,
  listAttachments,
  prepareAttachmentDataUrl,
  readAttachmentDataUrl,
  updateAttachmentColor,
  uploadAttachment,
} from "@/features/attachments/api";
import { cn } from "@/lib/cn";
import { extractErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

interface ProductPhotoCarouselProps {
  productId: number;
  productName: string;
  selectedColor?: string;
  availableColors?: string[];
  colorToDotHex?: (name: string) => string;
  onSelectColor?: (color: string) => void;
  onChanged?: () => void;
}

interface LoadedPhoto {
  record: AttachmentRecord;
  url: string;
}

/**
 * Horizontal lookbook carousel for product photos with color-variant photo tagging:
 * - Multi-file upload (button + drag & drop), automatically tagged to active color when filtered
 * - Smooth horizontal scroll-snap hero stage with prev/next arrows
 * - Horizontal scrollable thumbnail rail (hover or click to switch)
 * - 1-click color tag selector on the active photo + fullscreen lightbox
 */
export function ProductPhotoCarousel({
  productId,
  productName,
  selectedColor = "all",
  availableColors = [],
  colorToDotHex,
  onSelectColor,
  onChanged,
}: ProductPhotoCarouselProps) {
  const { lang } = useI18n();
  const [allPhotos, setAllPhotos] = useState<LoadedPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const thumbRailRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScroll = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  const isColorFiltered = selectedColor !== "all" && selectedColor.trim() !== "";

  const photos = useMemo(() => {
    if (!isColorFiltered) return allPhotos;
    const needle = selectedColor.trim().toLowerCase();
    return allPhotos.filter(
      (p) => (p.record.variant_color ?? "").trim().toLowerCase() === needle
    );
  }, [allPhotos, isColorFiltered, selectedColor]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAttachments("product", productId);
      const imageRecords = list.filter((a) =>
        (a.mime_type ?? "").startsWith("image/")
      );
      const loaded = await Promise.all(
        imageRecords.map(async (record) => {
          try {
            const url = await readAttachmentDataUrl(record.id);
            return { record, url } as LoadedPhoto;
          } catch {
            return null;
          }
        })
      );
      const valid = loaded.filter((x): x is LoadedPhoto => x !== null);
      setAllPhotos(valid);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    setActiveIdx(0);
    setLightboxOpen(false);
    void load();
  }, [load]);

  // Reset active slide when switching colors or when filtered photo count shrinks
  useEffect(() => {
    setActiveIdx((prev) =>
      photos.length === 0 ? 0 : Math.min(prev, photos.length - 1)
    );
    if (stageRef.current) {
      stageRef.current.scrollTo({ left: 0, behavior: "auto" });
    }
  }, [selectedColor, photos.length]);

  const scrollToIndex = useCallback((idx: number, smooth = true) => {
    setActiveIdx(idx);
    const stage = stageRef.current;
    if (stage) {
      isProgrammaticScroll.current = true;
      stage.scrollTo({
        left: idx * stage.clientWidth,
        behavior: smooth ? "smooth" : "auto",
      });
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        isProgrammaticScroll.current = false;
      }, 360);
    }
    const rail = thumbRailRef.current;
    if (rail) {
      const thumb = rail.children[idx] as HTMLElement | undefined;
      thumb?.scrollIntoView({
        behavior: smooth ? "smooth" : "auto",
        inline: "nearest",
        block: "nearest",
      });
    }
  }, []);

  function handleStageScroll() {
    if (isProgrammaticScroll.current) return;
    const stage = stageRef.current;
    if (!stage || stage.clientWidth === 0) return;
    const idx = Math.round(stage.scrollLeft / stage.clientWidth);
    if (idx >= 0 && idx < photos.length && idx !== activeIdx) {
      setActiveIdx(idx);
    }
  }

  useEffect(() => {
    if (!lightboxOpen || photos.length === 0) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setLightboxOpen(false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const next = (activeIdx - 1 + photos.length) % photos.length;
        scrollToIndex(next, false);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = (activeIdx + 1) % photos.length;
        scrollToIndex(next, false);
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [lightboxOpen, photos.length, activeIdx, scrollToIndex]);

  async function handleFiles(fileList: FileList | File[] | null) {
    if (!fileList) return;
    const files = Array.from(fileList).filter((f) =>
      f.type ? f.type.startsWith("image/") : true
    );
    if (files.length === 0) return;

    const targetColor = isColorFiltered ? selectedColor.trim() : null;
    setUploadProgress({ done: 0, total: files.length });
    setError(null);
    try {
      let done = 0;
      for (const file of files) {
        const prepared = await prepareAttachmentDataUrl(file);
        await uploadAttachment({
          entity_type: "product",
          entity_id: productId,
          original_name: prepared.fileName,
          mime_type: prepared.mimeType,
          base64_data: prepared.dataUrl,
          variant_color: targetColor,
        });
        done += 1;
        setUploadProgress({ done, total: files.length });
      }
      await load();
      // Newest uploads come first (ORDER BY id DESC), so jump cleanly to slide 0
      window.setTimeout(() => scrollToIndex(0, true), 50);
      onChanged?.();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete(attachmentId: number) {
    setError(null);
    try {
      await deleteAttachment(attachmentId);
      await load();
      onChanged?.();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  async function handleChangePhotoColor(
    attachmentId: number,
    nextColor: string
  ) {
    setError(null);
    try {
      const updated = await updateAttachmentColor(
        attachmentId,
        nextColor.trim() || null
      );
      setAllPhotos((prev) =>
        prev.map((p) =>
          p.record.id === attachmentId ? { ...p, record: updated } : p
        )
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  function nudgeRail(dir: -1 | 1) {
    thumbRailRef.current?.scrollBy({ left: dir * 180, behavior: "smooth" });
  }

  const activePhoto = photos[activeIdx] ?? null;
  const uploading = uploadProgress != null;

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />

      {/* Main Horizontal Slide Stage (4:5 Lookbook Ratio, capped so left pane never scrolls) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "group relative aspect-[4/5] max-h-[calc(88vh-13rem)] w-full overflow-hidden rounded-2xl border bg-surface-subtle/70 transition-colors",
          dragOver
            ? "border-accent ring-2 ring-accent/25"
            : "border-border/85"
        )}
      >
        {loading ? (
          <div className="flex h-full w-full items-center justify-center text-muted">
            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} />
          </div>
        ) : photos.length === 0 ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-2.5 rounded-xl px-4 py-3 transition-colors hover:bg-surface-hover/60"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-border-strong/80 bg-surface text-accent shadow-2xs">
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} />
                ) : (
                  <ImagePlus className="h-5 w-5" strokeWidth={1.65} />
                )}
              </div>
              <div>
                <p className="font-display text-sm font-medium text-foreground">
                  {uploading
                    ? lang === "en"
                      ? `Uploading ${uploadProgress.done}/${uploadProgress.total}...`
                      : `Đang tải ${uploadProgress.done}/${uploadProgress.total} ảnh...`
                    : isColorFiltered
                      ? lang === "en"
                        ? `Upload photos for ${selectedColor}`
                        : `Tải lên ảnh màu ${selectedColor}`
                      : lang === "en"
                        ? "Upload product photos"
                        : "Tải lên ảnh sản phẩm"}
                </p>
                <p className="mt-1 text-[11.5px] text-muted">
                  {lang === "en"
                    ? "Select or drop multiple photos at once"
                    : "Chọn hoặc kéo thả nhiều ảnh cùng lúc"}
                </p>
              </div>
            </button>

            {isColorFiltered && allPhotos.length > 0 && onSelectColor && (
              <button
                type="button"
                onClick={() => onSelectColor("all")}
                className="text-[11.5px] font-medium text-accent hover:underline"
              >
                {lang === "en"
                  ? `View all ${allPhotos.length} product photos`
                  : `Hoặc xem tất cả ${allPhotos.length} ảnh của sản phẩm`}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Horizontal scroll-snap track */}
            <div
              ref={stageRef}
              onScroll={handleStageScroll}
              className="flex h-full w-full snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {photos.map((photo) => (
                <div
                  key={photo.record.id}
                  className="h-full w-full shrink-0 snap-center"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="block h-full w-full focus:outline-none"
                    title={lang === "en" ? "Click to zoom" : "Bấm để phóng to"}
                  >
                    <img
                      src={photo.url}
                      alt={`${productName} - ${photo.record.original_name}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                </div>
              ))}
            </div>

            {/* Prev / Next floating arrows */}
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    scrollToIndex(
                      (activeIdx - 1 + photos.length) % photos.length
                    )
                  }
                  aria-label={lang === "en" ? "Previous photo" : "Ảnh trước"}
                  className="absolute left-2.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border/80 bg-surface/90 text-foreground shadow-sm opacity-0 transition-opacity hover:bg-surface group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    scrollToIndex((activeIdx + 1) % photos.length)
                  }
                  aria-label={lang === "en" ? "Next photo" : "Ảnh tiếp theo"}
                  className="absolute right-2.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border/80 bg-surface/90 text-foreground shadow-sm opacity-0 transition-opacity hover:bg-surface group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={2} />
                </button>
              </>
            )}

            {/* Top-right Zoom & Delete controls */}
            {activePhoto && (
              <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  title={lang === "en" ? "Zoom" : "Phóng to"}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/80 bg-surface/90 text-foreground shadow-xs hover:bg-surface"
                >
                  <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(activePhoto.record.id)}
                  title={lang === "en" ? "Remove photo" : "Xoá ảnh này"}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/80 bg-surface/90 text-subtle shadow-xs hover:border-rose-600 hover:bg-rose-600 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
              </div>
            )}

            {/* Bottom-left Quick Color Tag Picker on Active Photo */}
            {activePhoto && availableColors.length > 0 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface/92 px-2.5 py-0.5 text-[11px] font-medium text-foreground shadow-2xs"
              >
                {activePhoto.record.variant_color && colorToDotHex && (
                  <span
                    style={{
                      backgroundColor: colorToDotHex(
                        activePhoto.record.variant_color
                      ),
                    }}
                    className="h-2 w-2 shrink-0 rounded-full border border-border-strong/75"
                  />
                )}
                <select
                  aria-label={
                    lang === "en" ? "Assign photo to color" : "Gắn ảnh theo màu"
                  }
                  value={activePhoto.record.variant_color ?? ""}
                  onChange={(e) =>
                    void handleChangePhotoColor(
                      activePhoto.record.id,
                      e.target.value
                    )
                  }
                  className="cursor-pointer bg-transparent pr-1 text-[11px] font-medium text-foreground outline-none"
                >
                  <option value="">
                    {lang === "en" ? "General photo" : "Ảnh chung"}
                  </option>
                  {availableColors.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Bottom-right index counter pill */}
            <div className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full border border-border/75 bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-foreground shadow-2xs">
              {activeIdx + 1} / {photos.length}
            </div>
          </>
        )}

        {/* Drag-over overlay */}
        {dragOver && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-surface/85 text-accent">
            <Upload className="h-6 w-6" strokeWidth={1.75} />
            <span className="text-xs font-medium">
              {isColorFiltered
                ? lang === "en"
                  ? `Drop photos for ${selectedColor}`
                  : `Thả ảnh cho màu ${selectedColor}`
                : lang === "en"
                  ? "Drop photos to upload"
                  : "Thả ảnh vào đây để tải lên"}
            </span>
          </div>
        )}
      </div>

      {/* Horizontal Thumbnail Rail + Add More Tile */}
      <div className="relative flex items-center gap-1.5">
        {photos.length > 4 && (
          <button
            type="button"
            onClick={() => nudgeRail(-1)}
            aria-label="Scroll thumbnails left"
            className="inline-flex h-14 w-6 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-surface text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}

        <div
          ref={thumbRailRef}
          className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, idx) => {
            const isActive = idx === activeIdx;
            const photoColor = photo.record.variant_color;
            return (
              <button
                key={photo.record.id}
                type="button"
                onMouseEnter={() => scrollToIndex(idx, true)}
                onClick={() => scrollToIndex(idx, true)}
                aria-label={`${productName} ${idx + 1}`}
                title={
                  photoColor
                    ? `${photoColor} · ${photo.record.original_name}`
                    : photo.record.original_name
                }
                className={cn(
                  "relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border transition-all",
                  isActive
                    ? "border-accent ring-2 ring-accent/35"
                    : "border-border/85 opacity-75 hover:opacity-100"
                )}
              >
                <img
                  src={photo.url}
                  alt={photo.record.original_name}
                  className="h-full w-full object-cover"
                />
                {photoColor && colorToDotHex && !isColorFiltered && (
                  <span
                    style={{ backgroundColor: colorToDotHex(photoColor) }}
                    className="absolute bottom-1 left-1 h-2.5 w-2.5 rounded-full border border-white/90 shadow-xs"
                  />
                )}
              </button>
            );
          })}

          {/* Compact "+ Thêm" tile directly in rail */}
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title={
              isColorFiltered
                ? lang === "en"
                  ? `Add photos for ${selectedColor}`
                  : `Thêm ảnh cho màu ${selectedColor}`
                : lang === "en"
                  ? "Add more photos (multi-select supported)"
                  : "Thêm nhiều ảnh sản phẩm"
            }
            className="flex h-14 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-border-strong bg-surface-subtle/50 text-muted transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.85} />
            ) : (
              <>
                <ImagePlus className="h-4 w-4" strokeWidth={1.75} />
                <span className="text-[9.5px] font-medium">
                  {lang === "en" ? "Add" : "Thêm"}
                </span>
              </>
            )}
          </button>
        </div>

        {photos.length > 4 && (
          <button
            type="button"
            onClick={() => nudgeRail(1)}
            aria-label="Scroll thumbnails right"
            className="inline-flex h-14 w-6 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-surface text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>

      {uploadProgress && (
        <p className="text-center text-[11px] tabular-nums text-muted">
          {lang === "en"
            ? `Uploading ${uploadProgress.done} / ${uploadProgress.total} photos...`
            : `Đang tải lên ${uploadProgress.done} / ${uploadProgress.total} ảnh...`}
        </p>
      )}

      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxOpen &&
        activePhoto &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-6"
            onMouseDown={() => setLightboxOpen(false)}
          >
            <div
              className="animate-modal-in relative flex max-h-[90vh] max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-surface p-2.5 shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center justify-between gap-4 px-2 pt-0.5 text-xs text-subtle">
                <span className="truncate font-medium">
                  {productName}
                  {activePhoto.record.variant_color
                    ? ` · ${activePhoto.record.variant_color}`
                    : ""}{" "}
                  · {activeIdx + 1}/{photos.length}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Close"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface-hover hover:text-foreground"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="relative flex items-center justify-center">
                <img
                  src={activePhoto.url}
                  alt={activePhoto.record.original_name}
                  className="max-h-[76vh] w-auto rounded-xl object-contain"
                />
                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        scrollToIndex(
                          (activeIdx - 1 + photos.length) % photos.length,
                          false
                        )
                      }
                      aria-label="Previous"
                      className="absolute left-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border/80 bg-surface/90 text-foreground shadow-md hover:bg-surface"
                    >
                      <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        scrollToIndex((activeIdx + 1) % photos.length, false)
                      }
                      aria-label="Next"
                      className="absolute right-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border/80 bg-surface/90 text-foreground shadow-md hover:bg-surface"
                    >
                      <ChevronRight className="h-4 w-4" strokeWidth={2} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
