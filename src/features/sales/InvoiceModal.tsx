import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Printer, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { SaleOrderDetail } from "@/features/sales/api";
import { formatShortDate, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";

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
  const { prefs } = usePreferences();
  const toast = useToast();
  const [paperMode, setPaperMode] = useState<"a5" | "k80">("a5");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!detail) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [detail, onClose]);

  if (!detail) return null;

  const { order, items } = detail;
  const subtotal = items.reduce((sum, it) => sum + it.line_total_vnd, 0);
  const payLabel =
    PAYMENT_LABELS[order.payment_method]?.[lang] ?? order.payment_method;
  const invoiceCode =
    order.invoice_code || `HD-${String(order.id).padStart(4, "0")}`;
  const footerText =
    prefs.invoiceFooterNote.trim() ||
    (lang === "en"
      ? "Thank you for shopping at emxinh.house"
      : "Cảm ơn bạn đã mua sắm tại emxinh.house");

  async function handleCopySummary() {
    const lines: string[] = [
      `emxinh.house — ${invoiceCode} (${formatShortDate(order.sold_at)})`,
    ];
    if (order.customer_name) {
      lines.push(
        `${lang === "en" ? "Customer" : "Khách"}: ${order.customer_name}${order.customer_phone ? ` (${order.customer_phone})` : ""}`
      );
    }
    lines.push("----------------");
    for (const it of items) {
      const variant = [it.color, it.size].filter(Boolean).join(" / ");
      lines.push(
        `• ${it.product_name}${variant ? ` (${variant})` : ""} × ${it.qty}: ${formatVnd(it.line_total_vnd)}`
      );
    }
    lines.push("----------------");
    if (order.discount_vnd > 0) {
      lines.push(`${lang === "en" ? "Subtotal" : "Tạm tính"}: ${formatVnd(subtotal)}`);
      lines.push(
        `${lang === "en" ? "Discount" : "Giảm giá"}: -${formatVnd(order.discount_vnd)}`
      );
    }
    lines.push(
      `${lang === "en" ? "Total" : "Tổng thanh toán"}: ${formatVnd(order.total_vnd)} (${payLabel})`
    );
    lines.push(footerText);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      toast.success(
        lang === "en"
          ? "Copied receipt summary for Zalo/IG."
          : "Đã sao chép hoá đơn để gửi Zalo / IG."
      );
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(
        lang === "en" ? "Could not access clipboard." : "Không thể sao chép vào clipboard."
      );
    }
  }

  const isThermal = paperMode === "k80";

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        id="emxinh-printable-invoice"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className={`animate-modal-in flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-border/90 bg-surface transition-[max-width] duration-150 ${
          isThermal ? "max-w-[340px]" : "max-w-lg"
        }`}
      >
        {/* Top Action Bar (hidden when printing) */}
        <div className="no-print flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3">
          <div className="inline-flex h-8 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPaperMode("a5")}
              className={`inline-flex h-full items-center rounded-lg px-2.5 font-medium transition-all ${
                paperMode === "a5"
                  ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                  : "text-muted hover:text-foreground"
              }`}
            >
              A5
            </button>
            <button
              type="button"
              onClick={() => setPaperMode("k80")}
              className={`inline-flex h-full items-center rounded-lg px-2.5 font-medium transition-all ${
                paperMode === "k80"
                  ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                  : "text-muted hover:text-foreground"
              }`}
            >
              K80
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2} />
              ) : (
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>
                {copied
                  ? lang === "en"
                    ? "Copied"
                    : "Đã chép"
                  : lang === "en"
                    ? "Copy"
                    : "Gửi Zalo/IG"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{lang === "en" ? "Print" : "In"}</span>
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
        <div
          className={`min-h-0 flex-1 overflow-y-auto text-xs text-subtle ${
            isThermal ? "space-y-3 p-4 font-mono" : "space-y-4 p-6"
          }`}
        >
          <div
            className={`border-b border-dashed border-border-strong pb-3.5 ${
              isThermal ? "text-center" : "flex items-start justify-between"
            }`}
          >
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                emxinh.house
              </h2>
              <p className="mt-0.5 text-[11px] text-muted">
                {lang === "en" ? "Retail Receipt" : "Phiếu bán lẻ tại cửa hàng"}
              </p>
            </div>
            <div className={`${isThermal ? "mt-2" : "text-right"} tabular-nums`}>
              <p className="font-mono text-xs font-semibold text-foreground">
                {invoiceCode}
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
          <div className="overflow-x-auto border-y border-dashed border-border-strong py-2">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="text-[11px] text-muted">
                  <th className="py-1.5 pr-2 font-medium">
                    {lang === "en" ? "Item" : "Sản phẩm"}
                  </th>
                  <th className="px-1.5 py-1.5 text-right font-medium">SL</th>
                  {!isThermal && (
                    <th className="px-2 py-1.5 text-right font-medium">
                      {lang === "en" ? "Price" : "Đơn giá"}
                    </th>
                  )}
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
                        {isThermal ? ` · ${formatVnd(it.unit_sale_price_vnd)}` : ""}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums">
                      {it.qty}
                    </td>
                    {!isThermal && (
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                        {formatVnd(it.unit_sale_price_vnd)}
                      </td>
                    )}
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

          <p className="pt-2 text-center text-[11px] leading-relaxed text-muted">
            {footerText}
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
