import { useMemo, useState } from "react";
import { Grid3X3, Plus, X } from "lucide-react";
import { PurchaseOrderDetail, bulkAddOrderItems } from "./api";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { extractErrorMessage, parseCnyToFen } from "@/lib/format";

interface BulkSkuMatrixProps {
  orderId: number;
  onClose: () => void;
  onAdded: (updated: PurchaseOrderDetail, count: number) => void;
}

export function BulkSkuMatrix({ orderId, onClose, onAdded }: BulkSkuMatrixProps) {
  const { lang } = useI18n();
  const { prefs } = usePreferences();

  const [productName, setProductName] = useState("");
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [customColor, setCustomColor] = useState("");
  const [selectedSizes, setSelectedSizes] = useState<string[]>(["S", "M", "L"]);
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

  const combinations = useMemo(() => {
    const list: { key: string; color: string; size: string; qty: number }[] = [];
    const fallback = Math.max(0, Number.parseInt(defaultQty, 10) || 0);
    for (const color of colors) {
      for (const size of sizes) {
        const key = `${color}__${size}`;
        const raw = cellQty[key];
        const qty = raw !== undefined ? Math.max(0, Number.parseInt(raw, 10) || 0) : fallback;
        list.push({ key, color, size, qty });
      }
    }
    return list;
  }, [colors, sizes, defaultQty, cellQty]);

  const activeItems = combinations.filter((c) => c.qty > 0);
  const totalUnits = activeItems.reduce((s, c) => s + c.qty, 0);

  async function handleCommit(e: React.FormEvent) {
    e.preventDefault();
    if (!productName.trim()) {
      setError(lang === "en" ? "Enter a product name." : "Vui lòng nhập tên sản phẩm.");
      return;
    }
    if (activeItems.length === 0) {
      setError(lang === "en" ? "At least one variant must have qty > 0." : "Cần ít nhất 1 biến thể có số lượng > 0.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const origFen = parseCnyToFen(origPrice);
      const discFen = discPrice.trim() ? parseCnyToFen(discPrice) : origFen;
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
      onAdded(updated, activeItems.length);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "w-full rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1.5 text-xs text-[#1f1d1b] focus:border-[var(--accent)] focus:outline-none dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee]";

  return (
    <form
      onSubmit={handleCommit}
      className="mt-3 space-y-3 rounded-xl border border-accent-soft bg-[#faf7f4] p-4 dark:bg-[#1f1d1a]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid3X3 className="h-4 w-4 text-accent" strokeWidth={1.75} />
          <h5 className="text-xs font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
            {lang === "en"
              ? "Bulk SKU Matrix (Color × Size)"
              : "Tạo hàng loạt biến thể SKU (Màu × Size)"}
          </h5>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-[#756d65] hover:bg-[#ece7e1] dark:hover:bg-[#2a2723]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
        <input
          className={`${inputCls} sm:col-span-2`}
          placeholder={lang === "en" ? "Product name * (e.g. Baguette Muse Tee)" : "Tên sản phẩm * (vd: Áo Baguette Muse Tee)"}
          value={productName}
          onChange={(e) => setProductName(e.target.value)}
        />
        <input
          className={`${inputCls} tabular-nums`}
          placeholder={lang === "en" ? "Unit list price (¥)" : "Đơn giá gốc (¥)"}
          value={origPrice}
          onChange={(e) => setOrigPrice(e.target.value)}
        />
        <input
          className={`${inputCls} tabular-nums`}
          placeholder={lang === "en" ? "Unit net price (¥)" : "Đơn giá sau giảm (¥)"}
          value={discPrice}
          onChange={(e) => setDiscPrice(e.target.value)}
        />
      </div>

      {/* Color selector chips */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-[#5e5750] dark:text-[#a8a097]">
          {lang === "en" ? "Colors" : "Chọn nhiều Màu"}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {Array.from(new Set([...prefs.presetColors, ...selectedColors])).map((c) => {
            const active = selectedColors.includes(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => toggleColor(c)}
                className={`rounded-md px-2 py-0.5 text-xs transition ${
                  active
                    ? "btn-accent font-medium"
                    : "border border-[#dbd4cc] bg-white text-[#4a4540] hover:bg-[#f0ebe5] dark:border-[#35312c] dark:bg-[#141311] dark:text-[#c7c0b8]"
                }`}
              >
                {c}
              </button>
            );
          })}
          <div className="inline-flex items-center gap-1">
            <input
              className="w-32 rounded-md border border-[#dbd4cc] bg-white px-2 py-0.5 text-xs dark:border-[#35312c] dark:bg-[#141311]"
              placeholder={lang === "en" ? "+ Custom colors..." : "+ Màu khác (phẩy)..."}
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
              className="rounded-md border border-[#dbd4cc] bg-white px-2 py-0.5 text-xs hover:bg-[#f0ebe5] dark:border-[#35312c] dark:bg-[#141311]"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Size selector chips */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#5e5750] dark:text-[#a8a097]">
            Size:
          </span>
          {prefs.presetSizes.map((s) => {
            const active = selectedSizes.includes(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggleSize(s)}
                className={`rounded-md px-2 py-0.5 text-xs transition ${
                  active
                    ? "btn-accent font-medium"
                    : "border border-[#dbd4cc] bg-white text-[#4a4540] hover:bg-[#f0ebe5] dark:border-[#35312c] dark:bg-[#141311] dark:text-[#c7c0b8]"
                }`}
              >
                {s}
              </button>
            );
          })}
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5e5750] dark:text-[#a8a097]">
          <span>{lang === "en" ? "Default qty/cell:" : "SL mặc định/ô:"}</span>
          <input
            type="number"
            min={0}
            value={defaultQty}
            onChange={(e) => setDefaultQty(e.target.value)}
            className="w-14 rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 text-center text-xs tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
          />
        </label>
      </div>

      {/* Editable Color x Size qty grid */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#e7e2dc] text-[11px] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
              <th className="py-1.5 pr-2 font-medium">{lang === "en" ? "Color \\ Size" : "Màu \\ Size"}</th>
              {sizes.map((s) => (
                <th key={s} className="px-1.5 py-1.5 text-center font-medium">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ece7e1] dark:divide-[#2a2724]">
            {colors.map((c) => (
              <tr key={c || "__none"}>
                <td className="py-1.5 pr-2 font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                  {c || (lang === "en" ? "(No color)" : "(Mặc định)")}
                </td>
                {sizes.map((s) => {
                  const key = `${c}__${s}`;
                  const val = cellQty[key] ?? defaultQty;
                  return (
                    <td key={key} className="px-1 py-1 text-center">
                      <input
                        type="number"
                        min={0}
                        value={val}
                        onChange={(e) =>
                          setCellQty((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="w-14 rounded border border-[#dbd4cc] bg-white px-1.5 py-0.5 text-center text-xs tabular-nums dark:border-[#35312c] dark:bg-[#141311]"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-xs text-[#6f6861] tabular-nums dark:text-[#9c948b]">
          {lang === "en"
            ? `${activeItems.length} SKU lines · ${totalUnits} total units`
            : `${activeItems.length} dòng SKU · tổng ${totalUnits} cái`}
        </span>
        <button
          type="submit"
          disabled={busy || activeItems.length === 0}
          className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          {lang === "en"
            ? `Add ${activeItems.length} SKUs`
            : `Thêm ${activeItems.length} biến thể SKU`}
        </button>
      </div>
    </form>
  );
}
