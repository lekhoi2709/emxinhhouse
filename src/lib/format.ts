/**
 * Integer-safe currency, weight, and date formatting utilities.
 * - VND is stored as whole đồng (integer).
 * - CNY is stored as fen (1 CNY = 100 fen, integer).
 * - Weight is stored as grams (integer).
 */

const vndFormatter = new Intl.NumberFormat("vi-VN");

export function formatVnd(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return "—";
  return `${vndFormatter.format(Math.round(amount))} ₫`;
}

export function formatCnyFromFen(fen: number | null | undefined): string {
  if (fen == null || Number.isNaN(fen)) return "—";
  const sign = fen < 0 ? "-" : "";
  const abs = Math.abs(Math.round(fen));
  const yuan = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${sign}¥${yuan}.${cents}`;
}

/**
 * Parses a CNY string such as "129", "129.5", "129,50" into integer fen (×100).
 * Avoids floating-point rounding drift.
 */
export function parseCnyToFen(raw: string): number {
  const cleaned = raw.trim().replace(/[¥,\s]/g, (m) => (m === "," ? "." : ""));
  if (!cleaned) return 0;
  const negative = cleaned.startsWith("-");
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");
  const whole = Number.parseInt(wholePart || "0", 10);
  if (Number.isNaN(whole)) return 0;
  const padded = (fracPart + "00").slice(0, 2);
  const frac = Number.parseInt(padded, 10) || 0;
  const fen = whole * 100 + frac;
  return negative ? -fen : fen;
}

export function fenToInput(fen: number | null | undefined): string {
  if (fen == null || fen === 0) return "";
  const abs = Math.abs(Math.round(fen));
  const yuan = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${fen < 0 ? "-" : ""}${yuan}.${cents}`;
}

/** Parses whole VND string stripping dots/commas/spaces/₫ */
export function parseVnd(raw: string): number {
  const digits = raw.replace(/[^\d-]/g, "");
  if (!digits || digits === "-") return 0;
  return Number.parseInt(digits, 10) || 0;
}

export function formatKgFromGrams(grams: number | null | undefined): string {
  if (grams == null || grams <= 0) return "—";
  return `${(grams / 1000).toFixed(3).replace(/\.?0+$/, "")} kg`;
}

export function formatBpsPercent(bps: number | null | undefined): string {
  if (bps == null) return "—";
  return `${(bps / 100).toFixed(2)}%`;
}

export function formatWaitDuration(
  orderedAt: string | null | undefined,
  receivedAt: string | null | undefined
): string {
  if (!orderedAt || !receivedAt) return "—";
  const start = Date.parse(orderedAt);
  const end = Date.parse(receivedAt);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "—";
  const diffSecs = Math.floor((end - start) / 1000);
  const days = Math.floor(diffSecs / 86400);
  const hours = Math.floor((diffSecs % 86400) / 3600);
  const mins = Math.floor((diffSecs % 3600) / 60);
  if (days > 0) return `${days} ngày ${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  return `${hours} giờ ${mins} phút`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function extractErrorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message ?? "Đã xảy ra lỗi không xác định");
  }
  return "Đã xảy ra lỗi không xác định";
}

export const ORDER_STATUS_LABEL: Record<string, string> = {
  ordered: "Đã đặt",
  in_transit: "Đang về",
  received: "Đã nhận",
  cancelled: "Đã hủy",
};

export const ORDER_STATUS_CLASS: Record<string, string> = {
  ordered: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60",
  in_transit: "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60",
  received: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
  cancelled: "bg-stone-100 text-stone-600 border-stone-300 dark:bg-stone-800/60 dark:text-stone-400 dark:border-stone-700",
};

export const PLATFORM_LABEL: Record<string, string> = {
  taobao: "Taobao",
  "1688": "1688",
  other: "Khác",
};

export const ITEM_STATUS_LABEL: Record<string, string> = {
  ok: "Đạt",
  defective: "Lỗi nhẹ",
  missing: "Thiếu",
  cancelled: "Hủy",
};
