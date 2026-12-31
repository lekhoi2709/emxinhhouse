import { useState } from "react";
import { ClipboardPaste, Plus, Save, Trash2, X } from "lucide-react";
import { TrackingCode } from "@/features/batches/api";
import { bulkCreatePurchaseOrders } from "@/features/purchase-orders/api";
import { useI18n } from "@/lib/i18n";
import { estimateFxFeeVnd, usePreferences } from "@/lib/preferences";
import { extractErrorMessage, parseCnyToFen, parseVnd } from "@/lib/format";

interface DraftRow {
  shopName: string;
  shopOrderCode: string;
  trackingId: string;
  productName: string;
  color: string;
  size: string;
  qty: string;
  paidVnd: string;
  feeVnd: string;
  origCny: string;
  discCny: string;
  voucherCny: string;
  domShipCny: string;
  transitShipCny: string;
  weightG: string;
  note: string;
}

function emptyRow(defaultTrackingId: string): DraftRow {
  return {
    shopName: "",
    shopOrderCode: "",
    trackingId: defaultTrackingId,
    productName: "",
    color: "",
    size: "Freesize",
    qty: "1",
    paidVnd: "",
    feeVnd: "",
    origCny: "",
    discCny: "",
    voucherCny: "",
    domShipCny: "",
    transitShipCny: "",
    weightG: "",
    note: "",
  };
}

interface BulkOrdersGridProps {
  batchId: number;
  trackingCodes: TrackingCode[];
  onClose: () => void;
  onSaved: (count: number) => void;
}

export function BulkOrdersGrid({
  batchId,
  trackingCodes,
  onClose,
  onSaved,
}: BulkOrdersGridProps) {
  const { lang } = useI18n();
  const { prefs } = usePreferences();
  const defaultTc = trackingCodes[0] ? String(trackingCodes[0].id) : "";

  const [rows, setRows] = useState<DraftRow[]>([
    emptyRow(defaultTc),
    emptyRow(defaultTc),
    emptyRow(defaultTc),
  ]);
  const [defaultStatus, setDefaultStatus] = useState("ordered");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateCell(idx: number, field: keyof DraftRow, value: string) {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [field]: value };
        if (field === "paidVnd" && !r.feeVnd.trim()) {
          const est = estimateFxFeeVnd(parseVnd(value), prefs.defaultFxFeePercent);
          if (est > 0) next.feeVnd = String(est);
        }
        return next;
      })
    );
  }

  /** Supports pasting multi-row tab-separated values copied directly from Google Sheets / Excel. */
  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.trim()) return;
    e.preventDefault();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsed: DraftRow[] = lines.map((line) => {
      const cols = line.split("\t").map((c) => c.trim());
      // Expected quick paste order: Shop | Mã đơn | Tên SP | Màu | Size | SL | Tiền TT ₫ | Giá gốc ¥ | Voucher ¥ | Ghi chú
      const paid = cols[6] ?? "";
      const estFee = estimateFxFeeVnd(parseVnd(paid), prefs.defaultFxFeePercent);
      return {
        shopName: cols[0] ?? "",
        shopOrderCode: cols[1] ?? "",
        trackingId: defaultTc,
        productName: cols[2] ?? "",
        color: cols[3] ?? "",
        size: cols[4] || "Freesize",
        qty: cols[5] || "1",
        paidVnd: paid,
        feeVnd: estFee > 0 ? String(estFee) : "",
        origCny: cols[7] ?? "",
        discCny: cols[7] ?? "",
        voucherCny: cols[8] ?? "",
        domShipCny: "",
        transitShipCny: "",
        weightG: "",
        note: cols[9] ?? "",
      };
    });

    setRows((prev) => {
      const nonEmpty = prev.filter(
        (r) => r.shopName.trim() || r.productName.trim() || r.paidVnd.trim()
      );
      return [...nonEmpty, ...parsed];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const valid = rows.filter(
      (r) =>
        r.shopName.trim() ||
        r.shopOrderCode.trim() ||
        r.productName.trim() ||
        parseVnd(r.paidVnd) > 0
    );
    if (valid.length === 0) {
      setError(
        lang === "en"
          ? "Enter at least one order row before saving."
          : "Vui lòng nhập ít nhất 1 dòng đơn hàng."
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await bulkCreatePurchaseOrders(
        batchId,
        valid.map((r) => {
          const orig = parseCnyToFen(r.origCny);
          const disc = r.discCny.trim() ? parseCnyToFen(r.discCny) : orig;
          return {
            tracking_code_id: r.trackingId ? Number(r.trackingId) : null,
            shop_name: r.shopName.trim() || null,
            shop_order_code: r.shopOrderCode.trim() || null,
            status: defaultStatus,
            paid_vnd: parseVnd(r.paidVnd),
            payment_fee_vnd: parseVnd(r.feeVnd),
            domestic_shipping_cny_fen: parseCnyToFen(r.domShipCny),
            transit_shipping_cny_fen: parseCnyToFen(r.transitShipCny),
            voucher_cny_fen: parseCnyToFen(r.voucherCny),
            weight_g: r.weightG.trim() ? Number.parseInt(r.weightG, 10) || null : null,
            product_name: r.productName.trim() || null,
            color: r.color.trim() || null,
            size: r.size.trim() || "Freesize",
            qty: Math.max(1, Number.parseInt(r.qty, 10) || 1),
            unit_price_cny_fen: orig,
            unit_discounted_cny_fen: disc,
            seller_note: r.note.trim() || null,
          };
        })
      );
      onSaved(valid.length);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const cellCls =
    "w-full rounded border border-[#dbd4cc] bg-white px-2 py-1 text-xs text-[#1f1d1b] focus:border-[var(--accent)] focus:outline-none dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee]";

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 space-y-3 rounded-xl border border-accent-soft bg-[#faf7f4] p-4 dark:bg-[#1f1d1a]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
            {lang === "en"
              ? `Bulk Add Shop Orders (${rows.length} rows)`
              : `Nhập nhanh nhiều đơn shop (${rows.length} dòng)`}
          </h4>
          <p className="text-xs text-[#6f6861] dark:text-[#9c948b]">
            {lang === "en"
              ? `Auto-estimates ${prefs.defaultFxFeePercent}% FX fee from Paid VND. Press Tab across cells or paste TSV from Sheets.`
              : `Tự gợi ý phí chuyển đổi ${prefs.defaultFxFeePercent}% từ Tiền TT. Nhấn Tab chuyển ô hoặc dán nhiều dòng từ Sheet.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={defaultStatus}
            onChange={(e) => setDefaultStatus(e.target.value)}
            className="rounded-lg border border-[#dbd4cc] bg-white px-2 py-1 text-xs dark:border-[#35312c] dark:bg-[#141311]"
          >
            <option value="ordered">{lang === "en" ? "Status: Ordered" : "Trạng thái: Đã đặt"}</option>
            <option value="in_transit">{lang === "en" ? "Status: In transit" : "Trạng thái: Đang về"}</option>
            <option value="received">{lang === "en" ? "Status: Received" : "Trạng thái: Đã nhận"}</option>
          </select>
          <button
            type="button"
            onClick={() => setRows((p) => [...p, emptyRow(defaultTc)])}
            className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] bg-white px-2.5 py-1 text-xs font-medium dark:border-[#35312c] dark:bg-[#1a1917]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            {lang === "en" ? "Add row" : "Thêm dòng"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#756d65] hover:bg-[#ece7e1] dark:hover:bg-[#2a2723]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Quick paste box */}
      <div className="flex items-center gap-2">
        <ClipboardPaste className="h-3.5 w-3.5 shrink-0 text-[#756d65]" strokeWidth={1.75} />
        <textarea
          rows={1}
          onPaste={handlePaste}
          readOnly
          value=""
          placeholder={
            lang === "en"
              ? "Paste tab-separated rows here (Shop | OrderCode | Product | Color | Size | Qty | Paid VND | Orig ¥ | Voucher ¥ | Note)"
              : "Click vào đây và nhấn Cmd/Ctrl+V để dán nhiều dòng từ Sheet (Shop | Mã đơn | Tên SP | Màu | Size | SL | Tiền TT ₫ | Giá gốc ¥ | Voucher ¥ | Note)"
          }
          className="w-full resize-none rounded-lg border border-dashed border-[#cfc6bc] bg-white/70 px-2.5 py-1.5 text-xs text-[#6f6861] focus:border-[var(--accent)] focus:outline-none dark:border-[#3a3632] dark:bg-[#141311]/70 dark:text-[#9c948b]"
        />
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1060px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#e7e2dc] text-[11px] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
              <th className="py-1.5 pr-1.5 font-medium w-28">Shop</th>
              <th className="py-1.5 pr-1.5 font-medium w-32">{lang === "en" ? "Order code" : "Mã đơn"}</th>
              <th className="py-1.5 pr-1.5 font-medium w-44">{lang === "en" ? "Product" : "Tên SP"}</th>
              <th className="py-1.5 pr-1.5 font-medium w-24">{lang === "en" ? "Color" : "Màu"}</th>
              <th className="py-1.5 pr-1.5 font-medium w-20">Size</th>
              <th className="py-1.5 pr-1.5 font-medium w-14">SL</th>
              <th className="py-1.5 pr-1.5 font-medium w-28">{lang === "en" ? "Paid (₫)" : "Tiền TT (₫)"}</th>
              <th className="py-1.5 pr-1.5 font-medium w-24">{lang === "en" ? "FX fee (₫)" : "Phí CĐ (₫)"}</th>
              <th className="py-1.5 pr-1.5 font-medium w-20">{lang === "en" ? "Orig (¥)" : "Giá gốc ¥"}</th>
              <th className="py-1.5 pr-1.5 font-medium w-20">Voucher ¥</th>
              <th className="py-1.5 pr-1.5 font-medium w-20">{lang === "en" ? "Weight g" : "Cân (g)"}</th>
              <th className="py-1.5 w-7" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ece7e1] dark:divide-[#2a2724]">
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td className="py-1 pr-1.5">
                  <input className={cellCls} value={r.shopName} onChange={(e) => updateCell(idx, "shopName", e.target.value)} placeholder="Taozi" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} font-mono`} value={r.shopOrderCode} onChange={(e) => updateCell(idx, "shopOrderCode", e.target.value)} placeholder="3317..." />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={cellCls} value={r.productName} onChange={(e) => updateCell(idx, "productName", e.target.value)} placeholder="Rose Muse Dress" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={cellCls} value={r.color} onChange={(e) => updateCell(idx, "color", e.target.value)} placeholder="Trắng" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={cellCls} value={r.size} onChange={(e) => updateCell(idx, "size", e.target.value)} placeholder="S" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} tabular-nums`} type="number" min={1} value={r.qty} onChange={(e) => updateCell(idx, "qty", e.target.value)} />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} tabular-nums`} value={r.paidVnd} onChange={(e) => updateCell(idx, "paidVnd", e.target.value)} placeholder="465786" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} tabular-nums`} value={r.feeVnd} onChange={(e) => updateCell(idx, "feeVnd", e.target.value)} placeholder="13567" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} tabular-nums`} value={r.origCny} onChange={(e) => updateCell(idx, "origCny", e.target.value)} placeholder="129" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} tabular-nums`} value={r.voucherCny} onChange={(e) => updateCell(idx, "voucherCny", e.target.value)} placeholder="22.8" />
                </td>
                <td className="py-1 pr-1.5">
                  <input className={`${cellCls} tabular-nums`} value={r.weightG} onChange={(e) => updateCell(idx, "weightG", e.target.value)} placeholder="0" />
                </td>
                <td className="py-1 text-right">
                  <button
                    type="button"
                    onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}
                    disabled={rows.length <= 1}
                    className="rounded p-1 text-[#8c847b] hover:text-red-700 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#dbd4cc] px-3 py-1.5 text-xs font-medium dark:border-[#35312c]"
        >
          {lang === "en" ? "Cancel" : "Hủy"}
        </button>
        <button
          type="submit"
          disabled={busy}
          className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-medium disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
          {lang === "en" ? "Save all orders" : "Lưu tất cả đơn"}
        </button>
      </div>
    </form>
  );
}
