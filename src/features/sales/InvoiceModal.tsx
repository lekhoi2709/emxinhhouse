import { Printer, X } from "lucide-react";
import { SaleOrderDetail } from "@/features/sales/api";
import { formatShortDate, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

interface InvoiceModalProps {
  detail: SaleOrderDetail | null;
  onClose: () => void;
}

const PAYMENT_LABELS: Record<string, { vi: string; en: string }> = {
  cash: { vi: "Tiền mặt", en: "Cash" },
  transfer: { vi: "Chuyển khoản", en: "Bank transfer" },
  card: { vi: "Thẻ", en: "Card" },
  other: { vi: "Khác", en: "Other" },
};

export function InvoiceModal({ detail, onClose }: InvoiceModalProps) {
  const { lang } = useI18n();
  if (!detail) return null;

  const { order, items } = detail;
  const subtotal = items.reduce((sum, it) => sum + it.line_total_vnd, 0);
  const payLabel =
    PAYMENT_LABELS[order.payment_method]?.[lang] ?? order.payment_method;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        id="emxinh-printable-invoice"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
      >
        {/* Top Action Bar (hidden when printing) */}
        <div className="no-print flex h-12 items-center justify-between border-b border-border px-5">
          <span className="text-sm font-semibold text-foreground">
            {lang === "en" ? "Sales Invoice" : "Hoá đơn bán hàng"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{lang === "en" ? "Print" : "In hoá đơn"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Receipt Body */}
        <div className="space-y-4 p-6 text-xs text-subtle">
          <div className="flex items-start justify-between border-b border-dashed border-border-strong pb-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                emxinh.house
              </h2>
              <p className="mt-0.5 text-[11px] text-muted">
                {lang === "en" ? "Retail Receipt" : "Phiếu bán lẻ tại cửa hàng"}
              </p>
            </div>
            <div className="text-right tabular-nums">
              <p className="font-mono text-xs font-semibold text-foreground">
                {order.invoice_code || `HD-${String(order.id).padStart(4, "0")}`}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {formatShortDate(order.sold_at)}
              </p>
            </div>
          </div>

          {/* Customer & Payment info */}
          <div className="grid grid-cols-2 gap-3 text-[11.5px]">
            <div>
              <span className="text-muted">
                {lang === "en" ? "Customer" : "Khách hàng"}:
              </span>
              <p className="font-medium text-foreground">
                {order.customer_name || (lang === "en" ? "Walk-in guest" : "Khách lẻ")}
                {order.customer_phone ? ` · ${order.customer_phone}` : ""}
              </p>
            </div>
            <div className="text-right">
              <span className="text-muted">
                {lang === "en" ? "Payment" : "Thanh toán"}:
              </span>
              <p className="font-medium text-foreground">{payLabel}</p>
            </div>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto border-y border-border py-2">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="text-[11px] text-muted">
                  <th className="py-1.5 pr-2 font-medium">
                    {lang === "en" ? "Item" : "Sản phẩm"}
                  </th>
                  <th className="px-2 py-1.5 text-right font-medium">SL</th>
                  <th className="px-2 py-1.5 text-right font-medium">
                    {lang === "en" ? "Price" : "Đơn giá"}
                  </th>
                  <th className="py-1.5 pl-2 text-right font-medium">
                    {lang === "en" ? "Total" : "Thành tiền"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 pr-2">
                      <p className="font-medium text-foreground">
                        {it.product_name}
                      </p>
                      <p className="text-[11px] text-muted">
                        {it.color} / {it.size}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {it.qty}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {formatVnd(it.unit_sale_price_vnd)}
                    </td>
                    <td className="whitespace-nowrap py-2 pl-2 text-right font-medium tabular-nums">
                      {formatVnd(it.line_total_vnd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-muted">
              <span>{lang === "en" ? "Subtotal" : "Tạm tính"}</span>
              <span className="tabular-nums">{formatVnd(subtotal)}</span>
            </div>
            {order.discount_vnd > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>
                  {lang === "en" ? "Discount" : "Giảm giá"}
                  {order.promotion_name ? ` (${order.promotion_name})` : ""}
                </span>
                <span className="tabular-nums">-{formatVnd(order.discount_vnd)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
              <span>{lang === "en" ? "Total due" : "Tổng thanh toán"}</span>
              <span className="tabular-nums">{formatVnd(order.total_vnd)}</span>
            </div>
          </div>

          {order.note && (
            <p className="rounded-md bg-surface-subtle px-3 py-2 text-[11px] text-subtle">
              {order.note}
            </p>
          )}

          <p className="pt-2 text-center text-[11px] text-muted">
            {lang === "en"
              ? "Thank you for shopping at emxinh.house"
              : "Cảm ơn bạn đã mua sắm tại emxinh.house"}
          </p>
        </div>
      </div>
    </div>
  );
}
