import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus, Search, X } from "lucide-react";
import { ProductWithVariants } from "@/features/products/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

export type ProductPickerSelection =
  | { kind: "existing"; productId: number; name: string }
  | { kind: "create"; name: string };

interface ProductPickerPopoverProps {
  anchorRect: DOMRect | null;
  products: ProductWithVariants[];
  currentProductId?: number;
  currentProductName?: string;
  onSelect: (selection: ProductPickerSelection) => void;
  onClose: () => void;
}

/**
 * Portaled, viewport-clamped searchable product selector for reassigning an order line
 * (e.g. clicking the Product cell in BatchExcelView) without risking accidental typos.
 */
export function ProductPickerPopover({
  anchorRect,
  products,
  currentProductId,
  currentProductName,
  onSelect,
  onClose,
}: ProductPickerPopoverProps) {
  const { lang } = useI18n();
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(
    null
  );

  useLayoutEffect(() => {
    if (!anchorRect) return;
    const width = Math.min(Math.max(anchorRect.width + 80, 310), window.innerWidth - 16);
    const estHeight = 320;
    const spaceBelow = window.innerHeight - anchorRect.bottom;
    const top =
      spaceBelow >= estHeight || spaceBelow >= anchorRect.top
        ? Math.min(anchorRect.bottom + 4, window.innerHeight - estHeight - 8)
        : Math.max(8, anchorRect.top - estHeight - 4);
    const left = Math.max(
      8,
      Math.min(anchorRect.left, window.innerWidth - width - 8)
    );
    setPos({ top: Math.max(8, top), left, width });
  }, [anchorRect]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey, true);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey, true);
    };
  }, [onClose]);

  const trimmed = query.trim();

  const filtered = useMemo(() => {
    const q = trimmed.toLowerCase();
    const list = q
      ? products.filter(
          (p) =>
            p.product.name.toLowerCase().includes(q) ||
            (p.product.category ?? "").toLowerCase().includes(q)
        )
      : products;
    return list.slice(0, 60);
  }, [products, trimmed]);

  const exactExists = useMemo(() => {
    if (!trimmed) return true;
    const q = trimmed.toLowerCase();
    return products.some((p) => p.product.name.trim().toLowerCase() === q);
  }, [products, trimmed]);

  if (!anchorRect || !pos) return null;

  return createPortal(
    <div
      ref={panelRef}
      style={{ top: pos.top, left: pos.left, width: pos.width }}
      className="fixed z-[78] flex max-h-[340px] flex-col overflow-hidden rounded-xl border border-border-strong/90 bg-surface shadow-xl"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header + search input */}
      <div className="border-b border-border/80 bg-surface-subtle/50 p-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-muted">
          <span className="truncate">
            {lang === "en" ? "Assign line to product" : "Chọn sản phẩm cho dòng nhập"}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-5 w-5 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            strokeWidth={1.75}
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (filtered.length > 0 && trimmed) {
                  const first = filtered[0];
                  onSelect({
                    kind: "existing",
                    productId: first.product.id,
                    name: first.product.name,
                  });
                } else if (trimmed && !exactExists) {
                  onSelect({ kind: "create", name: trimmed });
                }
              }
            }}
            placeholder={
              currentProductName
                ? `${lang === "en" ? "Search..." : "Tìm SP..."} (${currentProductName})`
                : lang === "en"
                  ? "Search existing product or type new name..."
                  : "Tìm sản phẩm có sẵn hoặc gõ tên mới..."
            }
            className="h-8 w-full rounded-lg border border-border-strong/90 bg-surface pl-8 pr-2.5 text-xs text-foreground outline-none placeholder:text-muted focus:border-accent"
          />
        </div>
      </div>

      {/* Existing product list */}
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {filtered.length === 0 ? (
          <p className="px-2.5 py-4 text-center text-xs text-muted">
            {lang === "en"
              ? "No matching product in catalog."
              : "Không tìm thấy sản phẩm khớp trong danh mục."}
          </p>
        ) : (
          filtered.map((item) => {
            const isCurrent = item.product.id === currentProductId;
            const totalStock = item.variants.reduce((s, v) => s + v.stock_qty, 0);
            return (
              <button
                key={item.product.id}
                type="button"
                onClick={() =>
                  onSelect({
                    kind: "existing",
                    productId: item.product.id,
                    name: item.product.name,
                  })
                }
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                  isCurrent
                    ? "bg-accent-soft text-accent font-medium"
                    : "text-foreground hover:bg-surface-hover"
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{item.product.name}</div>
                  <div className="truncate text-[10.5px] text-muted">
                    {item.product.category ? `${item.product.category} · ` : ""}
                    {item.variants.length} SKU ·{" "}
                    {lang === "en" ? `Stock ${totalStock}` : `Tồn ${totalStock}`}
                  </div>
                </div>
                {isCurrent && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
              </button>
            );
          })
        )}
      </div>

      {/* Explicit create-new action only when typed name does not match an existing product */}
      {trimmed && !exactExists && (
        <div className="border-t border-border/80 bg-surface-subtle/50 p-1.5">
          <button
            type="button"
            onClick={() => onSelect({ kind: "create", name: trimmed })}
            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-accent transition-colors hover:bg-accent-soft/70"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span className="truncate">
              {lang === "en"
                ? `Create new product "${trimmed}"`
                : `Tạo sản phẩm mới "${trimmed}"`}
            </span>
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}
