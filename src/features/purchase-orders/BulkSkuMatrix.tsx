import { useMemo, useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ProductWithVariants } from "@/features/products/api";
import { PurchaseOrderDetail, bulkAddOrderItems } from "./api";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import {
  extractErrorMessage,
  formatCnyFromFen,
  parseCnyToFen,
} from "@/lib/format";

interface BulkSkuMatrixProps {
  orderId: number;
  catalogProducts?: ProductWithVariants[];
  onAdded: (updated: PurchaseOrderDetail, count: number) => void;
}

export function BulkSkuMatrix({
  orderId,
  catalogProducts = [],
  onAdded,
}: BulkSkuMatrixProps) {
  const { lang } = useI18n();
  const { prefs } = usePreferences();

  const [productName, setProductName] = useState("");
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [customColor, setCustomColor] = useState("");
  const [selectedSizes, setSelectedSizes] = useState<string[]>(["S", "M", "L"]);
  const [customSize, setCustomSize] = useState("");
  const [origPrice, setOrigPrice] = useState("");
  const [discPrice, setDiscPrice] = useState("");
  const [defaultQty, setDefaultQty] = useState("1");
  const [cellQty, setCellQty] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const colors = selectedColors.length > 0 ? selectedColors : [""];
  const sizes = selectedSizes.length > 0 ? selectedSizes : ["Freesize"];

  function toggleColor(c: string) {
    setSelectedColors((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    );
  }

  function addCustomColor() {
    const parts = customColor
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setSelectedColors((prev) => Array.from(new Set([...prev, ...parts])));
    setCustomColor("");
  }

  function toggleSize(s: string) {
    setSelectedSizes((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    );
  }

  function addCustomSize() {
    const parts = customSize
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setSelectedSizes((prev) => Array.from(new Set([...prev, ...parts])));
    setCustomSize("");
  }

  function fillAllCells(qty: number) {
    setDefaultQty(String(qty));
    setCellQty({});
  }

  const combinations = useMemo(() => {
    const list: { key: string; color: string; size: string; qty: number }[] = [];
    const fallback = Math.max(0, Number.parseInt(defaultQty, 10) || 0);
    for (const color of colors) {
      for (const size of sizes) {
        const key = `${color}__${size}`;
        const raw = cellQty[key];
        const qty =
          raw !== undefined ? Math.max(0, Number.parseInt(raw, 10) || 0) : fallback;
        list.push({ key, color, size, qty });
      }
    }
    return list;
  }, [colors, sizes, defaultQty, cellQty]);

  const activeItems = combinations.filter((c) => c.qty > 0);
  const totalUnits = activeItems.reduce((s, c) => s + c.qty, 0);

  const origFen = parseCnyToFen(origPrice);
  const discFen = discPrice.trim() ? parseCnyToFen(discPrice) : origFen;
  const estTotalCnyFen = totalUnits * discFen;

  async function handleCommit(e: React.FormEvent) {
    e.preventDefault();
    if (!productName.trim()) {
      setError(
        lang === "en" ? "Enter a product name." : "Vui lòng nhập tên sản phẩm."
      );
      return;
    }
    if (activeItems.length === 0) {
      setError(
        lang === "en"
          ? "At least one cell must have quantity > 0."
          : "Cần ít nhất 1 ô Màu × Size có số lượng > 0."
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await bulkAddOrderItems(
        orderId,
        activeItems.map((it) => ({
          product_name: productName.trim(),
          color: it.color,
          size: it.size,
          qty: it.qty,
          unit_price_cny_fen: origFen,
          unit_discounted_cny_fen: discFen,
          item_status: "ok",
        }))
      );
      setProductName("");
      setOrigPrice("");
      setDiscPrice("");
      setCellQty({});
      onAdded(updated, activeItems.length);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "h-9 w-full rounded-lg border border-border-strong/90 bg-surface px-3 text-xs text-foreground outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15";

  const allColors = Array.from(new Set([...prefs.presetColors, ...selectedColors]));
  const allSizes = Array.from(new Set([...prefs.presetSizes, ...selectedSizes]));

  return (
    <form onSubmit={handleCommit} className="space-y-4">
      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Row 1: Aligned product + CNY pricing fields */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <div className="flex flex-col gap-1.5 text-xs lg:col-span-5">
          <span className="h-4 font-medium text-subtle">
            {lang === "en" ? "Product name *" : "Tên sản phẩm *"}
          </span>
          <input
            list={`matrix-product-list-${orderId}`}
            className={inputCls}
            placeholder={
              lang === "en"
                ? "e.g., Baguette Muse Tee"
                : "VD: Áo Baguette Muse Tee"
            }
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
          />
          <datalist id={`matrix-product-list-${orderId}`}>
            {catalogProducts.map((p) => (
              <option key={p.product.id} value={p.product.name} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-col gap-1.5 text-xs lg:col-span-3">
          <span className="h-4 font-medium text-subtle">
            {lang === "en" ? "List price (¥)" : "Đơn giá gốc (¥)"}
          </span>
          <input
            className={`${inputCls} tabular-nums`}
            placeholder="0.00"
            value={origPrice}
            onChange={(e) => setOrigPrice(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5 text-xs lg:col-span-3">
          <span className="h-4 font-medium text-subtle">
            {lang === "en" ? "Net price (¥)" : "Giá sau giảm (¥)"}
          </span>
          <input
            className={`${inputCls} tabular-nums`}
            placeholder={origPrice || "0.00"}
            value={discPrice}
            onChange={(e) => setDiscPrice(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5 text-xs lg:col-span-1">
          <span className="h-4 truncate font-medium text-subtle">
            {lang === "en" ? "Default" : "SL ô"}
          </span>
          <input
            type="number"
            min={0}
            value={defaultQty}
            onChange={(e) => setDefaultQty(e.target.value)}
            className={`${inputCls} px-2 text-center tabular-nums`}
          />
        </div>
      </div>

      {/* Row 2: Color & Size chip pickers */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-subtle">
            {lang === "en" ? "Colors" : "Màu sắc"}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {allColors.map((c) => {
              const active = selectedColors.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleColor(c)}
                  className={`inline-flex h-7 items-center rounded-lg px-2.5 text-xs transition-colors ${
                    active
                      ? "btn-accent font-medium"
                      : "border border-border bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                  }`}
                >
                  {c}
                </button>
              );
            })}
            <div className="inline-flex items-center gap-1">
              <input
                className="h-7 w-28 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground outline-none focus:border-accent"
                placeholder={lang === "en" ? "+ Other..." : "+ Màu khác..."}
                value={customColor}
                onChange={(e) => setCustomColor(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomColor();
                  }
                }}
              />
              <button
                type="button"
                onClick={addCustomColor}
                aria-label="Add color"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-strong bg-surface text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-subtle">
            {lang === "en" ? "Sizes" : "Kích cỡ (Size)"}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {allSizes.map((s) => {
              const active = selectedSizes.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSize(s)}
                  className={`inline-flex h-7 items-center rounded-lg px-2.5 text-xs transition-colors ${
                    active
                      ? "btn-accent font-medium"
                      : "border border-border bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                  }`}
                >
                  {s}
                </button>
              );
            })}
            <div className="inline-flex items-center gap-1">
              <input
                className="h-7 w-24 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground outline-none focus:border-accent"
                placeholder={lang === "en" ? "+ Size..." : "+ Size..."}
                value={customSize}
                onChange={(e) => setCustomSize(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomSize();
                  }
                }}
              />
              <button
                type="button"
                onClick={addCustomSize}
                aria-label="Add size"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-strong bg-surface text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Editable Matrix Table with row totals & quick fill */}
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-subtle/60 px-3 py-2 text-[11px] text-muted">
          <span>
            {lang === "en"
              ? "Enter quantity per Color × Size (0 skips that variant)"
              : "Nhập số lượng từng ô Màu × Size (nhập 0 để bỏ qua biến thể đó)"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fillAllCells(1)}
              className="rounded border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "All = 1" : "Tất cả = 1"}
            </button>
            <button
              type="button"
              onClick={() => fillAllCells(0)}
              className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              {lang === "en" ? "Reset 0" : "Đặt 0"}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/30 text-[11px] text-muted">
                <th className="px-3 py-2 font-medium">
                  {lang === "en" ? "Color \\ Size" : "Màu \\ Size"}
                </th>
                {sizes.map((s) => (
                  <th key={s} className="px-2 py-2 text-center font-medium">
                    {s}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">
                  {lang === "en" ? "Subtotal" : "Tổng"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {colors.map((c) => {
                const rowSum = sizes.reduce((sum, s) => {
                  const key = `${c}__${s}`;
                  const raw = cellQty[key];
                  const q =
                    raw !== undefined
                      ? Math.max(0, Number.parseInt(raw, 10) || 0)
                      : Math.max(0, Number.parseInt(defaultQty, 10) || 0);
                  return sum + q;
                }, 0);
                return (
                  <tr key={c || "__none"}>
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-foreground">
                      {c || (lang === "en" ? "(Default)" : "(Mặc định)")}
                    </td>
                    {sizes.map((s) => {
                      const key = `${c}__${s}`;
                      const val = cellQty[key] ?? defaultQty;
                      const num = Number.parseInt(val, 10) || 0;
                      return (
                        <td key={key} className="px-1.5 py-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            value={val}
                            onChange={(e) =>
                              setCellQty((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className={`h-8 w-14 rounded-md border px-1.5 text-center font-mono text-xs tabular-nums outline-none transition-colors focus:border-accent ${
                              num > 0
                                ? "border-accent-soft bg-accent-soft/50 font-semibold text-foreground"
                                : "border-border bg-surface text-muted"
                            }`}
                          />
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-subtle">
                      {rowSum}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer summary + primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-muted tabular-nums">
          <span className="font-medium text-foreground">{activeItems.length}</span>{" "}
          {lang === "en" ? "SKUs" : "dòng SKU"} ·{" "}
          <span className="font-medium text-foreground">{totalUnits}</span>{" "}
          {lang === "en" ? "units" : "cái"}
          {estTotalCnyFen > 0 && (
            <>
              {" "}· {lang === "en" ? "Est." : "Tạm tính"}{" "}
              <span className="font-semibold text-accent">
                {formatCnyFromFen(estTotalCnyFen)}
              </span>
            </>
          )}
        </div>
        <button
          type="submit"
          disabled={busy || activeItems.length === 0}
          className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          <span>
            {lang === "en"
              ? `Add ${activeItems.length} SKUs`
              : `Thêm ${activeItems.length} biến thể SKU`}
          </span>
        </button>
      </div>
    </form>
  );
}
