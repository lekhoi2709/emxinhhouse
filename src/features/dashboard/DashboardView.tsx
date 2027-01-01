import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, RefreshCw } from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import {
  DateRangeFilter,
  DateRangeValue,
  rangeFromPreset,
} from "@/components/ui/DateRangeFilter";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavSection, WorkspaceId } from "@/components/ui/Sidebar";
import { StatsStrip } from "@/components/ui/StatsStrip";
import { StatusDot } from "@/components/ui/StatusDot";
import { BatchSummary, listBatches } from "@/features/batches/api";
import { CashflowResponse, listCashflow } from "@/features/cashflow/api";
import { InventoryResponse, listInventory } from "@/features/inventory/api";
import { listSales, SalesListResponse } from "@/features/sales/api";
import { extractErrorMessage, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { getCached, setCached } from "@/lib/viewCache";

interface DashboardViewProps {
  onNavigate: (section: NavSection, workspace?: WorkspaceId) => void;
}

type HealthStatus = "good" | "caution" | "bad" | "neutral";

function marginStatus(pct: number | null): HealthStatus {
  if (pct == null) return "neutral";
  if (pct >= 45) return "good";
  if (pct >= 30) return "caution";
  return "bad";
}

function marginStatusTone(
  status: HealthStatus
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "good":
      return "success";
    case "caution":
      return "warning";
    case "bad":
      return "danger";
    default:
      return "neutral";
  }
}

// Harmonized Soft Parisian Boutique chart palette (calm on both Warm Pearl & Plum Charcoal)
const CHART_SAGE = "#5d8f75";
const CHART_OCHRE = "#c99762";
const CHART_ROSE = "#b85668";
const CHART_PLUM = "#8b7fa8";
const CHART_ACCENT = "var(--accent)";

function shortMoney(vnd: number): string {
  const abs = Math.abs(vnd);
  if (abs >= 1_000_000) {
    return `${(vnd / 1_000_000).toFixed(1).replace(/\.0$/, "")}tr`;
  }
  if (abs >= 1_000) {
    return `${Math.round(vnd / 1_000)}k`;
  }
  return String(vnd);
}

function shortDay(iso: string): string {
  const m = iso.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso.slice(0, 5);
  return `${m[3]}/${m[2]}`;
}

/** Monotone-clamped smooth cubic Bezier curve through (x, y) points — never dips below baselineY. */
function buildSilkSpline(
  pts: { x: number; y: number }[],
  minY: number,
  maxY: number
): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const clamp = (v: number) => Math.max(minY, Math.min(maxY, v));
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const tension = 0.22;
    const dx = p2.x - p1.x;
    const cp1x = p1.x + dx * 0.42;
    const cp1y = clamp(p1.y + (p2.y - p0.y) * tension);
    const cp2x = p2.x - dx * 0.42;
    const cp2y = clamp(p2.y - (p3.y - p1.y) * tension);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

interface DashboardSnapshot {
  sales: SalesListResponse;
  inventory: InventoryResponse;
  cashflow: CashflowResponse;
  batches: BatchSummary[];
}

interface WaffleSku {
  variantId: number;
  name: string;
  meta: string;
  stockQty: number;
  costVnd: number | null;
  priceVnd: number | null;
  status: "healthy" | "low" | "out";
  needsPrice: boolean;
  thinMargin: boolean;
  filterKey: "unpriced" | "thin_margin" | null;
}

const WafflePebbleGrid = memo(function WafflePebbleGrid({
  skus,
  onHover,
  onSelect,
  onOpenAll,
}: {
  skus: WaffleSku[];
  onHover: (sku: WaffleSku) => void;
  onSelect: (sku: WaffleSku) => void;
  onOpenAll: () => void;
}) {
  return (
    <>
      {skus.slice(0, 64).map((sku) => {
        const bg =
          sku.status === "healthy"
            ? CHART_SAGE
            : sku.status === "low"
              ? CHART_OCHRE
              : "var(--border-strong)";
        return (
          <button
            key={sku.variantId}
            type="button"
            onMouseEnter={() => onHover(sku)}
            onFocus={() => onHover(sku)}
            onClick={() => onSelect(sku)}
            aria-label={`${sku.name} (${sku.meta})`}
            style={{ backgroundColor: bg }}
            className={`relative h-4 w-4 rounded-[5px] opacity-85 transition-transform duration-150 will-change-transform hover:z-10 hover:scale-125 hover:opacity-100 hover:shadow-xs focus-visible:z-10 focus-visible:scale-125 focus-visible:opacity-100 ${
              sku.needsPrice || sku.thinMargin
                ? "ring-1 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface)]"
                : ""
            }`}
          />
        );
      })}
      {skus.length > 64 && (
        <button
          type="button"
          onClick={onOpenAll}
          className="inline-flex h-4 items-center rounded bg-surface-subtle px-1.5 text-[10px] font-medium tabular-nums text-muted hover:text-foreground"
        >
          +{skus.length - 64}
        </button>
      )}
    </>
  );
});

const InventoryWaffleBlock = memo(function InventoryWaffleBlock({
  lang,
  totalSkus,
  waffleSkus,
  onNavigate,
}: {
  lang: string;
  totalSkus: number;
  waffleSkus: WaffleSku[];
  onNavigate: (section: NavSection, workspace?: WorkspaceId) => void;
}) {
  const [hoveredPebble, setHoveredPebble] = useState<WaffleSku | null>(null);

  const handleHover = useCallback((sku: WaffleSku) => {
    setHoveredPebble(sku);
  }, []);

  const handleSelect = useCallback(
    (sku: WaffleSku) => {
      if (sku.filterKey) {
        setCached("inventory:initial_price_filter", sku.filterKey);
      }
      onNavigate("inventory", "warehouse");
    },
    [onNavigate]
  );

  const handleOpenAll = useCallback(() => {
    onNavigate("inventory", "warehouse");
  }, [onNavigate]);

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[16px] font-medium text-foreground">
            {lang === "en"
              ? "Inventory Waffle & Alerts"
              : "Bản đồ tồn kho & cảnh báo"}
          </h3>
          <p className="mt-0.5 h-[18px] truncate text-[11.5px] leading-[18px] tabular-nums text-muted">
            {hoveredPebble ? (
              <span className="text-foreground">
                <strong className="font-medium">{hoveredPebble.name}</strong> (
                {hoveredPebble.meta}) ·{" "}
                {lang === "en"
                  ? `Stock ${hoveredPebble.stockQty}`
                  : `Tồn ${hoveredPebble.stockQty}`}{" "}
                ·{" "}
                {hoveredPebble.needsPrice
                  ? lang === "en"
                    ? "Unpriced"
                    : "Chưa đặt giá"
                  : formatVnd(hoveredPebble.priceVnd)}
              </span>
            ) : lang === "en" ? (
              "Each pebble represents one SKU — hover to inspect, click to open"
            ) : (
              "Mỗi ô là 1 SKU trong kho — rê chuột xem nhanh, bấm để mở"
            )}
          </p>
        </div>
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted">
          {totalSkus} SKU
        </span>
      </div>

      {/* Interactive SKU Pebble Waffle Matrix (container-level leave prevents gap flicker) */}
      <div
        onMouseLeave={() => setHoveredPebble(null)}
        className="mt-3.5 flex flex-wrap items-center gap-1.5"
      >
        <WafflePebbleGrid
          skus={waffleSkus}
          onHover={handleHover}
          onSelect={handleSelect}
          onOpenAll={handleOpenAll}
        />
      </div>
    </>
  );
});

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { lang } = useI18n();
  const { prefs } = usePreferences();
  const cached = getCached<DashboardSnapshot>("dashboard");

  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    rangeFromPreset("all")
  );
  const [sales, setSales] = useState<SalesListResponse | null>(
    cached?.sales ?? null
  );
  const [inventory, setInventory] = useState<InventoryResponse | null>(
    cached?.inventory ?? null
  );
  const [cashflow, setCashflow] = useState<CashflowResponse | null>(
    cached?.cashflow ?? null
  );
  const [batches, setBatches] = useState<BatchSummary[]>(cached?.batches ?? []);
  const [loading, setLoading] = useState(!cached);
  const [mounted, setMounted] = useState(Boolean(cached));
  const [error, setError] = useState<string | null>(null);

  // Interactive chart states
  const [barMode, setBarMode] = useState<"sales" | "batches">("sales");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const loadAll = useCallback(
    async (showSpinner = false) => {
      const isAll = dateRange.preset === "all";
      if (showSpinner || (isAll && !getCached<DashboardSnapshot>("dashboard"))) {
        setLoading(true);
      }
      setError(null);
      try {
        const [s, inv, cf, b] = await Promise.all([
          listSales("all", 300, dateRange.from, dateRange.to),
          listInventory("", "all", prefs.lowStockThreshold),
          listCashflow("all", "all", dateRange.from, dateRange.to),
          listBatches(),
        ]);
        if (isAll) {
          setCached<DashboardSnapshot>("dashboard", {
            sales: s,
            inventory: inv,
            cashflow: cf,
            batches: b,
          });
        }
        setSales(s);
        setInventory(inv);
        setCashflow(cf);
        setBatches(b);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [prefs.lowStockThreshold, dateRange.preset, dateRange.from, dateRange.to]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (!loading) {
      const t = setTimeout(() => setMounted(true), 40);
      return () => clearTimeout(t);
    }
  }, [loading]);

  const metrics = useMemo(() => {
    const rev = sales?.summary.total_revenue_vnd ?? 0;
    const profit = sales?.summary.total_profit_vnd ?? 0;
    const actualMarginPct =
      rev > 0 ? Math.round((profit / rev) * 1000) / 10 : null;

    const skuItems = inventory?.items ?? [];
    const unpricedCount = skuItems.filter(
      (x) => !x.default_sale_price_vnd || x.default_sale_price_vnd <= 0
    ).length;

    const pricedWithCost = skuItems
      .filter(
        (x) =>
          x.default_sale_price_vnd != null &&
          x.default_sale_price_vnd > 0 &&
          x.last_unit_cost_vnd != null &&
          x.last_unit_cost_vnd > 0
      )
      .map((x) => ({
        item: x,
        margin:
          ((x.default_sale_price_vnd! - x.last_unit_cost_vnd!) /
            x.default_sale_price_vnd!) *
          100,
      }));

    const thinMarginCount = pricedWithCost.filter((x) => x.margin < 30).length;
    const avgExpectedMargin =
      pricedWithCost.length > 0
        ? Math.round(
            (pricedWithCost.reduce((s, x) => s + x.margin, 0) /
              pricedWithCost.length) *
              10
          ) / 10
        : null;

    const effectiveMargin = actualMarginPct ?? avgExpectedMargin;

    // Group completed sales by day (last 7 active days)
    const byDay = new Map<
      string,
      { label: string; primary: number; secondary: number; batchId?: number }
    >();
    for (const o of sales?.orders ?? []) {
      if (o.status !== "completed") continue;
      const dayKey = o.sold_at.slice(0, 10);
      const cur = byDay.get(dayKey) ?? {
        label: shortDay(dayKey),
        primary: 0,
        secondary: 0,
      };
      cur.primary += o.total_vnd;
      cur.secondary += Math.max(0, o.profit_vnd);
      byDay.set(dayKey, cur);
    }
    const salesSeries = Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([, v]) => v);

    // Top 6 batches by goods paid vs transit shipping
    const batchSeries = [...batches]
      .slice(0, 6)
      .reverse()
      .map((b) => ({
        label: b.batch_code,
        primary: b.total_paid_vnd,
        secondary: b.total_transit_shipping_vnd,
        batchId: b.id,
      }));

    // Cashflow slices sorted largest-first for Proportional Editorial Mosaic
    const cf = cashflow?.summary;
    const slices = [
      {
        id: "sales",
        label: lang === "en" ? "Retail sales" : "Bán lẻ",
        kind: lang === "en" ? "Inflow" : "Tiền vào",
        value: cf?.sales_income_vnd ?? 0,
        color: CHART_SAGE,
      },
      {
        id: "imports",
        label: lang === "en" ? "Import orders" : "Nhập hàng",
        kind: lang === "en" ? "Outflow" : "Tiền ra",
        value: cf?.purchase_expense_vnd ?? 0,
        color: CHART_ACCENT,
      },
      {
        id: "opex",
        label: lang === "en" ? "Operating cost" : "Chi vận hành",
        kind: lang === "en" ? "Outflow" : "Tiền ra",
        value: cf?.manual_expense_vnd ?? 0,
        color: CHART_OCHRE,
      },
      {
        id: "other_in",
        label: lang === "en" ? "Other income" : "Thu khác",
        kind: lang === "en" ? "Inflow" : "Tiền vào",
        value: cf?.manual_income_vnd ?? 0,
        color: CHART_PLUM,
      },
    ]
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value);

    // Stock composition & Waffle Matrix items
    const totalSkus = inventory?.summary.total_skus ?? 0;
    const lowCount = inventory?.summary.low_stock_count ?? 0;
    const outCount = inventory?.summary.out_of_stock_count ?? 0;
    const healthyCount = Math.max(0, totalSkus - lowCount - outCount);

    const waffleSkus: WaffleSku[] = skuItems
      .map((x) => {
        const status: WaffleSku["status"] =
          x.stock_qty <= 0
            ? "out"
            : x.stock_qty <= prefs.lowStockThreshold
              ? "low"
              : "healthy";
        const needsPrice =
          !x.default_sale_price_vnd || x.default_sale_price_vnd <= 0;
        const margin =
          !needsPrice && x.last_unit_cost_vnd && x.last_unit_cost_vnd > 0
            ? ((x.default_sale_price_vnd! - x.last_unit_cost_vnd) /
                x.default_sale_price_vnd!) *
              100
            : null;
        const thinMargin = margin != null && margin < 30;
        const filterKey: WaffleSku["filterKey"] = needsPrice
          ? "unpriced"
          : thinMargin
            ? "thin_margin"
            : null;
        return {
          variantId: x.variant_id,
          name: x.product_name,
          meta: `${x.color || "—"} / ${x.size}`,
          stockQty: x.stock_qty,
          costVnd: x.last_unit_cost_vnd,
          priceVnd: x.default_sale_price_vnd,
          status,
          needsPrice,
          thinMargin,
          filterKey,
        };
      })
      .sort((a, b) => {
        const rank = (s: WaffleSku["status"]) =>
          s === "healthy" ? 0 : s === "low" ? 1 : 2;
        return rank(a.status) - rank(b.status);
      });

    // Top 3 actionable SKUs needing owner attention
    const attentionSkus: {
      variantId: number;
      name: string;
      meta: string;
      issueLabel: string;
      issueTone: "warning" | "danger" | "neutral";
      filterKey: "unpriced" | "thin_margin" | null;
      costVnd: number | null;
    }[] = [];

    for (const x of skuItems) {
      if (attentionSkus.length >= 3) break;
      if (!x.default_sale_price_vnd || x.default_sale_price_vnd <= 0) {
        attentionSkus.push({
          variantId: x.variant_id,
          name: x.product_name,
          meta: `${x.color || "—"} / ${x.size}`,
          issueLabel: lang === "en" ? "Unpriced" : "Chưa đặt giá",
          issueTone: "warning",
          filterKey: "unpriced",
          costVnd: x.last_unit_cost_vnd,
        });
      }
    }
    for (const p of pricedWithCost) {
      if (attentionSkus.length >= 3) break;
      if (
        p.margin < 30 &&
        !attentionSkus.some((a) => a.variantId === p.item.variant_id)
      ) {
        attentionSkus.push({
          variantId: p.item.variant_id,
          name: p.item.product_name,
          meta: `${p.item.color || "—"} / ${p.item.size}`,
          issueLabel: `${lang === "en" ? "Margin" : "Biên"} ${Math.round(p.margin)}%`,
          issueTone: "danger",
          filterKey: "thin_margin",
          costVnd: p.item.last_unit_cost_vnd,
        });
      }
    }
    for (const x of skuItems) {
      if (attentionSkus.length >= 3) break;
      if (
        x.stock_qty <= prefs.lowStockThreshold &&
        !attentionSkus.some((a) => a.variantId === x.variant_id)
      ) {
        attentionSkus.push({
          variantId: x.variant_id,
          name: x.product_name,
          meta: `${x.color || "—"} / ${x.size}`,
          issueLabel:
            x.stock_qty <= 0
              ? lang === "en"
                ? "Out of stock"
                : "Hết hàng"
              : lang === "en"
                ? `${x.stock_qty} left`
                : `Còn ${x.stock_qty}`,
          issueTone: x.stock_qty <= 0 ? "neutral" : "warning",
          filterKey: null,
          costVnd: x.last_unit_cost_vnd,
        });
      }
    }

    return {
      rev,
      profit,
      actualMarginPct,
      avgExpectedMargin,
      effectiveMargin,
      unpricedCount,
      thinMarginCount,
      salesSeries,
      batchSeries,
      slices,
      totalSkus,
      healthyCount,
      lowCount,
      outCount,
      waffleSkus,
      attentionSkus,
    };
  }, [sales, inventory, cashflow, batches, lang, prefs.lowStockThreshold]);

  // Auto-switch spline chart to batches when there are no sales yet
  const effectiveBarMode =
    barMode === "sales" &&
    metrics.salesSeries.length === 0 &&
    metrics.batchSeries.length > 0
      ? "batches"
      : barMode;
  const activeSeries =
    effectiveBarMode === "sales" ? metrics.salesSeries : metrics.batchSeries;

  const maxVal = Math.max(
    1,
    ...activeSeries.map((d) => Math.max(d.primary, d.secondary))
  );

  // Silk-Ribbon Spline SVG coordinate system (column-centered x for 0.0px alignment at any width)
  const svgW = 600;
  const svgH = 160;
  const padTop = 26;
  const baselineY = 148;
  const plotH = baselineY - padTop;

  const splinePoints = activeSeries.map((pt, idx) => {
    const x = ((idx + 0.5) / Math.max(1, activeSeries.length)) * svgW;
    const y1 =
      mounted && pt.primary > 0
        ? baselineY - Math.max(10, (pt.primary / maxVal) * plotH)
        : baselineY;
    const y2 =
      mounted && pt.secondary > 0
        ? baselineY - Math.max(6, (pt.secondary / maxVal) * plotH)
        : baselineY;
    return { ...pt, x, y1, y2 };
  });

  const primaryLinePath = buildSilkSpline(
    splinePoints.map((p) => ({ x: p.x, y: p.y1 })),
    padTop,
    baselineY
  );
  const primaryAreaPath =
    splinePoints.length >= 2
      ? `${primaryLinePath} L ${splinePoints[splinePoints.length - 1].x.toFixed(1)} ${baselineY} L ${splinePoints[0].x.toFixed(1)} ${baselineY} Z`
      : "";
  const hasSecondary = splinePoints.some((p) => p.secondary > 0);
  const secondaryLinePath = hasSecondary
    ? buildSilkSpline(
        splinePoints.map((p) => ({ x: p.x, y: p.y2 })),
        padTop,
        baselineY
      )
    : "";

  // 20-Petal Luxury Timepiece Dial (5% per petal, clockwise from 12 o'clock)
  const totalPetals = 20;
  const clampedMargin = Math.max(0, Math.min(100, metrics.effectiveMargin ?? 0));
  const activePetals =
    metrics.effectiveMargin != null && mounted
      ? Math.round((clampedMargin / 100) * totalPetals)
      : 0;
  const mStatus = marginStatus(metrics.effectiveMargin);

  // Cashflow Mosaic math
  const flowTotal = metrics.slices.reduce((s, x) => s + x.value, 0);

  const cardClass =
    "atelier-sheet rounded-2xl border border-border/90 bg-surface";

  const statusWord =
    mStatus === "good"
      ? lang === "en"
        ? "Healthy"
        : "Tốt"
      : mStatus === "caution"
        ? lang === "en"
          ? "Watch"
          : "Trung bình"
        : mStatus === "bad"
          ? lang === "en"
            ? "Low"
            : "Cảnh báo"
          : lang === "en"
            ? "Unpriced"
            : "Chưa có giá";

  return (
    <div className="space-y-4">
      <PageHeader
        title={lang === "en" ? "Overview" : "Tổng quan"}
        subtitle={
          lang === "en"
            ? "Live margin health, cashflow mix, and stock alerts."
            : "Biên lợi nhuận, dòng tiền và tồn kho theo thời gian thực."
        }
        actions={
          <>
            <DateRangeFilter
              value={dateRange}
              onChange={setDateRange}
              size="default"
            />
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <BookOpen className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
              <span>{lang === "en" ? "Guide" : "Cẩm nang"}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAll(true)}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                strokeWidth={1.75}
              />
              <span>{lang === "en" ? "Refresh" : "Làm mới"}</span>
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Calm Monochrome-Ink Studio KPI Strip */}
      <StatsStrip
        columns={4}
        items={[
          {
            label: lang === "en" ? "Revenue" : "Doanh thu",
            value: formatVnd(metrics.rev),
            sub:
              lang === "en"
                ? `${sales?.summary.order_count ?? 0} completed orders`
                : `${sales?.summary.order_count ?? 0} đơn hoàn tất`,
          },
          {
            label: lang === "en" ? "Gross profit" : "Lợi nhuận gộp",
            value: formatVnd(metrics.profit),
            sub:
              lang === "en"
                ? `COGS ${formatVnd(sales?.summary.total_cost_vnd ?? 0)}`
                : `Giá vốn ${formatVnd(sales?.summary.total_cost_vnd ?? 0)}`,
          },
          {
            label: lang === "en" ? "Net cashflow" : "Dòng tiền ròng",
            value: formatVnd(cashflow?.summary.net_cashflow_vnd ?? 0),
            sub:
              lang === "en"
                ? `In ${shortMoney(cashflow?.summary.total_income_vnd ?? 0)} · Out ${shortMoney(cashflow?.summary.total_expense_vnd ?? 0)}`
                : `Thu ${shortMoney(cashflow?.summary.total_income_vnd ?? 0)} · Chi ${shortMoney(cashflow?.summary.total_expense_vnd ?? 0)}`,
          },
          {
            label: lang === "en" ? "Inventory value" : "Vốn tồn kho",
            value: formatVnd(inventory?.summary.total_value_vnd ?? 0),
            valueClassName: "text-accent",
            sub:
              lang === "en"
                ? `${inventory?.summary.total_units ?? 0} units in stock`
                : `${inventory?.summary.total_units ?? 0} sản phẩm trong kho`,
          },
        ]}
      />

      {/* Row 1: Silk-Ribbon Area Spline (8 cols) + 20-Petal Luxury Timepiece Dial (4 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CHART 1: Silk-Ribbon Area Spline + Interactive Pearl Lollipop Stems */}
        <section
          className={`${cardClass} flex flex-col justify-between p-5 lg:col-span-8`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {effectiveBarMode === "sales"
                  ? lang === "en"
                    ? "Revenue & Profit Ribbon"
                    : "Nhịp doanh thu & lợi nhuận"
                  : lang === "en"
                    ? "Import Batches Cadence"
                    : "Nhịp nhập hàng theo đợt"}
              </h3>
              <div className="mt-1 flex h-[18px] items-center truncate text-[11.5px] leading-[18px] tabular-nums">
                {hoveredIdx != null && activeSeries[hoveredIdx] ? (
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-foreground">
                      {activeSeries[hoveredIdx].label}
                    </span>
                    <span className="text-accent">
                      {effectiveBarMode === "sales" ? "DT" : "Tiền hàng"}:{" "}
                      {formatVnd(activeSeries[hoveredIdx].primary)}
                    </span>
                    <span className="text-subtle">
                      {effectiveBarMode === "sales" ? "Lãi" : "Ship TC"}:{" "}
                      {formatVnd(activeSeries[hoveredIdx].secondary)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-3.5 text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: CHART_ACCENT }}
                      />
                      {effectiveBarMode === "sales"
                        ? lang === "en"
                          ? "Revenue"
                          : "Doanh thu"
                        : lang === "en"
                          ? "Goods paid"
                          : "Tiền hàng"}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-0.5 w-3 border-t-2 border-dashed"
                        style={{
                          borderColor:
                            effectiveBarMode === "sales"
                              ? CHART_SAGE
                              : CHART_OCHRE,
                        }}
                      />
                      {effectiveBarMode === "sales"
                        ? lang === "en"
                          ? "Profit"
                          : "Lãi gộp"
                        : lang === "en"
                          ? "Transit ship"
                          : "Ship trung chuyển"}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="inline-flex h-8 shrink-0 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBarMode("sales")}
                className={`inline-flex h-full items-center rounded-lg px-2.5 font-medium transition-all ${
                  effectiveBarMode === "sales"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? "Sales" : "Bán lẻ"}
              </button>
              <button
                type="button"
                onClick={() => setBarMode("batches")}
                className={`inline-flex h-full items-center rounded-lg px-2.5 font-medium transition-all ${
                  effectiveBarMode === "batches"
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? "Batches" : "Đợt nhập"}
              </button>
            </div>
          </div>

          {splinePoints.length === 0 ? (
            <div className="flex h-52 items-center justify-center text-xs text-muted">
              {lang === "en" ? "No data yet" : "Chưa có dữ liệu"}
            </div>
          ) : (
            <div
              className="mt-4"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Plot area: responsive non-distorting ribbon SVG + exact column-aligned interactive nodes */}
              <div className="relative h-44 w-full">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                >
                  <defs>
                    <linearGradient
                      id="emx-silk-ribbon"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--accent)"
                        stopOpacity="0.22"
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--accent)"
                        stopOpacity="0.01"
                      />
                    </linearGradient>
                  </defs>

                  {/* Whisper-quiet horizontal editorial guides */}
                  {[padTop, padTop + plotH / 2].map((gy, gi) => (
                    <line
                      key={gi}
                      x1="0"
                      x2={svgW}
                      y1={gy}
                      y2={gy}
                      stroke="var(--border)"
                      strokeWidth="1"
                      strokeDasharray="3 4"
                      vectorEffect="non-scaling-stroke"
                      opacity="0.65"
                    />
                  ))}
                  <line
                    x1="0"
                    x2={svgW}
                    y1={baselineY}
                    y2={baselineY}
                    stroke="var(--border)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />

                  {/* Translucent Silk Ribbon Fill */}
                  {primaryAreaPath && (
                    <path
                      d={primaryAreaPath}
                      fill="url(#emx-silk-ribbon)"
                      className="transition-all duration-500 ease-out"
                    />
                  )}

                  {/* Secondary Couture-Stitch Dashed Curve */}
                  {secondaryLinePath && (
                    <path
                      d={secondaryLinePath}
                      fill="none"
                      stroke={
                        effectiveBarMode === "sales" ? CHART_SAGE : CHART_OCHRE
                      }
                      strokeWidth="1.75"
                      strokeDasharray="4 4"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      opacity="0.9"
                    />
                  )}

                  {/* Primary Smooth Velvet Curve */}
                  {primaryLinePath && (
                    <path
                      d={primaryLinePath}
                      fill="none"
                      stroke={CHART_ACCENT}
                      strokeWidth="2.25"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}

                  {/* Vertical hairline lollipop stems */}
                  {splinePoints.map((pt, idx) => {
                    if (pt.primary <= 0) return null;
                    const active = hoveredIdx === idx;
                    return (
                      <line
                        key={`stem-${pt.label}-${idx}`}
                        x1={pt.x}
                        x2={pt.x}
                        y1={pt.y1}
                        y2={baselineY}
                        stroke={active ? CHART_ACCENT : "var(--border-strong)"}
                        strokeWidth={active ? "1.5" : "1"}
                        strokeDasharray={active ? undefined : "2 3"}
                        vectorEffect="non-scaling-stroke"
                        opacity={active ? 0.9 : 0.6}
                      />
                    );
                  })}
                </svg>

                {/* Exact column-centered interactive hit columns with crisp CSS pearl nodes */}
                <div
                  className="relative grid h-full w-full"
                  style={{
                    gridTemplateColumns: `repeat(${splinePoints.length}, minmax(0, 1fr))`,
                  }}
                >
                  {splinePoints.map((pt, idx) => {
                    const active = hoveredIdx === idx;
                    const hasPrimary = pt.primary > 0;
                    const top1Pct = (pt.y1 / svgH) * 100;
                    const top2Pct = (pt.y2 / svgH) * 100;
                    return (
                      <button
                        key={`col-${pt.label}-${idx}`}
                        type="button"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => {
                          if (
                            effectiveBarMode === "batches" &&
                            pt.batchId != null
                          ) {
                            setCached("batches:initial_batch_id", pt.batchId);
                            onNavigate("batches", "warehouse");
                          } else {
                            onNavigate("sales", "warehouse");
                          }
                        }}
                        title={
                          effectiveBarMode === "batches"
                            ? lang === "en"
                              ? `Open ${pt.label}`
                              : `Mở chi tiết ${pt.label}`
                            : lang === "en"
                              ? "Open retail sales"
                              : "Mở lịch sử bán lẻ"
                        }
                        className="group/pt relative h-full w-full focus:outline-none"
                      >
                        {/* Value callout hovering directly above pearl node */}
                        <span
                          style={{ top: `calc(${top1Pct}% - 22px)` }}
                          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10.5px] tabular-nums transition-colors ${
                            !hasPrimary
                              ? "text-muted/65"
                              : active
                                ? "font-semibold text-foreground"
                                : "text-muted"
                          }`}
                        >
                          {hasPrimary ? shortMoney(pt.primary) : "—"}
                        </span>

                        {/* Secondary node dot */}
                        {pt.secondary > 0 && (
                          <span
                            style={{
                              top: `${top2Pct}%`,
                              backgroundColor:
                                effectiveBarMode === "sales"
                                  ? CHART_SAGE
                                  : CHART_OCHRE,
                            }}
                            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-surface transition-transform ${
                              active ? "h-2.5 w-2.5 scale-110" : "h-2 w-2"
                            }`}
                          />
                        )}

                        {/* Primary crisp CSS pearl ring node */}
                        <span
                          style={{
                            top: `${top1Pct}%`,
                            borderColor: hasPrimary
                              ? CHART_ACCENT
                              : "var(--border-strong)",
                            backgroundColor:
                              active && hasPrimary
                                ? CHART_ACCENT
                                : "var(--surface)",
                          }}
                          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-all duration-150 ${
                            active
                              ? "h-3 w-3 shadow-xs"
                              : hasPrimary
                                ? "h-2.5 w-2.5"
                                : "h-2 w-2"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Perfectly aligned clickable axis labels */}
              <div
                className="grid gap-1 pt-1"
                style={{
                  gridTemplateColumns: `repeat(${splinePoints.length}, minmax(0, 1fr))`,
                }}
              >
                {splinePoints.map((pt, idx) => {
                  const active = hoveredIdx === idx;
                  return (
                    <button
                      key={`btn-${pt.label}-${idx}`}
                      type="button"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onClick={() => {
                        if (
                          effectiveBarMode === "batches" &&
                          pt.batchId != null
                        ) {
                          setCached("batches:initial_batch_id", pt.batchId);
                          onNavigate("batches", "warehouse");
                        } else {
                          onNavigate("sales", "warehouse");
                        }
                      }}
                      className={`truncate rounded-lg py-1 text-center text-[11px] font-medium transition-colors ${
                        active
                          ? "bg-accent-soft text-accent"
                          : "text-subtle hover:bg-surface-hover hover:text-foreground"
                      }`}
                    >
                      {pt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* CHART 2: 20-Petal Luxury Parisian Timepiece Dial (Biên lợi nhuận) */}
        <section
          className={`${cardClass} flex flex-col justify-between p-5 lg:col-span-4`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {lang === "en" ? "Profit Margin" : "Biên lợi nhuận"}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {lang === "en" ? "Boutique dial · 45% target" : "La bàn lãi gộp · mốc 45%"}
              </p>
            </div>
            <StatusDot tone={marginStatusTone(mStatus)}>{statusWord}</StatusDot>
          </div>

          <div className="my-2 flex flex-col items-center justify-center">
            <div className="relative flex h-44 w-44 items-center justify-center">
              <svg viewBox="0 0 180 180" className="h-full w-full">
                {/* Delicate inner medallion hairline */}
                <circle
                  cx="90"
                  cy="90"
                  r="54"
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                  opacity="0.7"
                />

                {/* 20 Radial Timepiece Petals (each = 5%, clockwise from 12 o'clock) */}
                {Array.from({ length: totalPetals }).map((_, idx) => {
                  const angleDeg = -90 + idx * (360 / totalPetals);
                  const rad = (angleDeg * Math.PI) / 180;
                  const isTarget = idx === 8; // 45% boutique benchmark jewel
                  const isLit = idx < activePetals;
                  const rIn = 63;
                  const rOut = isTarget ? 82 : isLit ? 78 : 74;
                  const x1 = 90 + Math.cos(rad) * rIn;
                  const y1 = 90 + Math.sin(rad) * rIn;
                  const x2 = 90 + Math.cos(rad) * rOut;
                  const y2 = 90 + Math.sin(rad) * rOut;

                  const litColor =
                    idx < 6
                      ? CHART_ROSE
                      : idx < 9
                        ? CHART_OCHRE
                        : CHART_SAGE;

                  return (
                    <line
                      key={idx}
                      x1={x1.toFixed(1)}
                      y1={y1.toFixed(1)}
                      x2={x2.toFixed(1)}
                      y2={y2.toFixed(1)}
                      stroke={
                        isLit
                          ? litColor
                          : isTarget
                            ? "var(--accent)"
                            : "var(--border-strong)"
                      }
                      strokeWidth={isTarget ? "4" : isLit ? "4.5" : "3"}
                      strokeLinecap="round"
                      opacity={isLit ? 0.95 : isTarget ? 0.75 : 0.45}
                      style={{
                        transition: `stroke 350ms ease ${idx * 20}ms, opacity 350ms ease ${idx * 20}ms`,
                      }}
                    />
                  );
                })}
              </svg>

              {/* Center Medallion Readout */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                {metrics.effectiveMargin != null ? (
                  <>
                    <span className="text-[24px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                      {metrics.effectiveMargin}%
                    </span>
                    <span className="mt-1 text-[10.5px] text-muted">
                      {metrics.actualMarginPct != null
                        ? lang === "en"
                          ? "Realized"
                          : "Thực tế"
                        : lang === "en"
                          ? "Estimated"
                          : "Ước tính"}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "No prices" : "Chưa đặt giá"}
                    </span>
                    {metrics.unpricedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCached("inventory:initial_price_filter", "unpriced");
                          onNavigate("inventory", "warehouse");
                        }}
                        className="mt-1.5 inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-2.5 py-1 text-[10.5px] font-medium text-accent transition-opacity hover:opacity-85"
                      >
                        <span>
                          {lang === "en"
                            ? `Price ${metrics.unpricedCount}`
                            : `Đặt giá ${metrics.unpricedCount}`}
                        </span>
                        <ArrowRight className="h-2.5 w-2.5" strokeWidth={2} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <dl className="divide-y divide-border/70 border-t border-border/75 pt-2 text-xs tabular-nums">
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-muted">
                {lang === "en" ? "Realized margin" : "Biên thực tế"}
              </dt>
              <dd className="font-medium text-foreground">
                {metrics.actualMarginPct != null
                  ? `${metrics.actualMarginPct}%`
                  : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-muted">
                {lang === "en" ? "Priced catalog avg." : "Ước tính tồn kho"}
              </dt>
              <dd className="font-medium text-foreground">
                {metrics.avgExpectedMargin != null
                  ? `${metrics.avgExpectedMargin}%`
                  : "—"}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Row 2: Proportional Editorial Mosaic (5 cols) + Live SKU Waffle Matrix & Ledger (7 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CHART 3: Proportional Editorial Mosaic / Bento Treemap (Cơ cấu dòng tiền) */}
        <section className={`${cardClass} flex flex-col p-5 lg:col-span-5`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {lang === "en" ? "Cashflow Mosaic" : "Tỷ trọng dòng tiền"}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {lang === "en"
                  ? "Proportional tiles by cashflow source"
                  : "Tỷ lệ dòng tiền vào & ra theo từng nguồn"}
              </p>
            </div>
            {flowTotal > 0 && (
              <span className="text-xs font-medium tabular-nums text-muted">
                {shortMoney(flowTotal)}
              </span>
            )}
          </div>

          {metrics.slices.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-12 text-xs text-muted">
              {lang === "en" ? "No cashflow yet" : "Chưa có giao dịch thu chi"}
            </div>
          ) : metrics.slices.length === 1 ? (
            /* Single dominant source — clean full editorial tile */
            (() => {
              const s = metrics.slices[0];
              return (
                <button
                  type="button"
                  onClick={() => onNavigate("cashflow", "finance")}
                  style={{
                    backgroundColor: `color-mix(in srgb, ${s.color} 11%, var(--surface))`,
                    borderColor: `color-mix(in srgb, ${s.color} 28%, var(--border))`,
                  }}
                  className="group mt-4 flex flex-1 flex-col justify-between rounded-xl border p-4 text-left transition-all hover:shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      <span>{s.label}</span>
                    </span>
                    <span className="text-[11px] text-muted">{s.kind}</span>
                  </div>
                  <div className="mt-8 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[30px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                        100%
                      </p>
                      <p className="mt-1.5 text-xs font-medium tabular-nums text-subtle">
                        {formatVnd(s.value)}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </button>
              );
            })()
          ) : (
            /* Multi-source Proportional Mosaic: Largest anchor left + proportional stack right */
            (() => {
              const lead = metrics.slices[0];
              const rest = metrics.slices.slice(1);
              const leadPct =
                flowTotal > 0 ? Math.round((lead.value / flowTotal) * 100) : 0;
              const leadHovered = hoveredSlice === lead.id;

              return (
                <div className="mt-4 grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-12">
                  {/* Lead tile */}
                  <button
                    type="button"
                    onClick={() => onNavigate("cashflow", "finance")}
                    onMouseEnter={() => setHoveredSlice(lead.id)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    style={{
                      backgroundColor: `color-mix(in srgb, ${lead.color} ${leadHovered ? 16 : 11}%, var(--surface))`,
                      borderColor: `color-mix(in srgb, ${lead.color} ${leadHovered ? 42 : 26}%, var(--border))`,
                    }}
                    className="group flex min-h-[168px] flex-col justify-between rounded-xl border p-4 text-left transition-all sm:col-span-6"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: lead.color }}
                        />
                        <span>{lead.label}</span>
                      </span>
                    </div>

                    <div>
                      <p className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                        {leadPct}%
                      </p>
                      <p className="mt-1.5 text-xs font-medium tabular-nums text-subtle">
                        {formatVnd(lead.value)}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-muted">
                        {lead.kind}
                      </p>
                    </div>
                  </button>

                  {/* Right proportional vertical stack */}
                  <div className="flex flex-col gap-2.5 sm:col-span-6">
                    {rest.map((s) => {
                      const pct =
                        flowTotal > 0
                          ? Math.max(1, Math.round((s.value / flowTotal) * 100))
                          : 0;
                      const isHov = hoveredSlice === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onNavigate("cashflow", "finance")}
                          onMouseEnter={() => setHoveredSlice(s.id)}
                          onMouseLeave={() => setHoveredSlice(null)}
                          style={{
                            flexGrow: Math.max(12, pct),
                            backgroundColor: `color-mix(in srgb, ${s.color} ${isHov ? 16 : 10}%, var(--surface))`,
                            borderColor: `color-mix(in srgb, ${s.color} ${isHov ? 42 : 24}%, var(--border))`,
                          }}
                          className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all"
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="truncate">{s.label}</span>
                            </p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                              {formatVnd(s.value)}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                            {pct}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          )}
        </section>

        {/* CHART 4: Live Interactive SKU Waffle Matrix + Actionable SKU Ledger */}
        <section
          className={`${cardClass} flex flex-col overflow-hidden lg:col-span-7`}
        >
          <div className="p-5 pb-4">
            <InventoryWaffleBlock
              lang={lang}
              totalSkus={metrics.totalSkus}
              waffleSkus={metrics.waffleSkus}
              onNavigate={onNavigate}
            />

            {/* Quiet Legend + Quick Filter Counters */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted">
              <div className="flex flex-wrap items-center gap-3.5">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-[3px]"
                    style={{ backgroundColor: CHART_SAGE }}
                  />
                  {lang === "en" ? "Healthy" : "Còn đủ"}{" "}
                  <strong className="font-medium text-foreground">
                    {metrics.healthyCount}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-[3px]"
                    style={{ backgroundColor: CHART_OCHRE }}
                  />
                  {lang === "en" ? "Low" : "Sắp hết"}{" "}
                  <strong className="font-medium text-foreground">
                    {metrics.lowCount}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[3px] bg-border-strong" />
                  {lang === "en" ? "Out" : "Hết"}{" "}
                  <strong className="font-medium text-foreground">
                    {metrics.outCount}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setCached("inventory:initial_price_filter", "thin_margin");
                    onNavigate("inventory", "warehouse");
                  }}
                  className="text-subtle transition-colors hover:text-accent"
                >
                  {lang === "en" ? "Margin <30%:" : "Biên <30%:"}{" "}
                  <strong className="text-foreground">
                    {metrics.thinMarginCount}
                  </strong>
                </button>
                <span className="text-border-strong">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setCached("inventory:initial_price_filter", "unpriced");
                    onNavigate("inventory", "warehouse");
                  }}
                  className="text-subtle transition-colors hover:text-accent"
                >
                  {lang === "en" ? "Unpriced:" : "Chưa giá:"}{" "}
                  <strong className="text-foreground">
                    {metrics.unpricedCount}
                  </strong>
                </button>
              </div>
            </div>
          </div>

          {/* Live Ledger Evidence: Top 3 SKUs needing immediate attention */}
          {metrics.attentionSkus.length > 0 ? (
            <div className="border-t border-border/75">
              <table className="atelier-table-sm">
                <thead>
                  <tr>
                    <th className="pl-5!">
                      {lang === "en" ? "Needs attention" : "SKU cần xử lý"}
                    </th>
                    <th>{lang === "en" ? "Status" : "Tình trạng"}</th>
                    <th className="text-right">
                      {lang === "en" ? "Cost" : "Giá vốn"}
                    </th>
                    <th className="w-8 pr-5!" />
                  </tr>
                </thead>
                <tbody>
                  {metrics.attentionSkus.map((sku) => (
                    <tr
                      key={sku.variantId}
                      onClick={() => {
                        if (sku.filterKey) {
                          setCached(
                            "inventory:initial_price_filter",
                            sku.filterKey
                          );
                        }
                        onNavigate("inventory", "warehouse");
                      }}
                      className="group cursor-pointer"
                    >
                      <td className="max-w-[220px] pl-5!">
                        <p className="truncate font-medium text-foreground">
                          {sku.name}
                        </p>
                        <p className="truncate text-[11px] text-muted">
                          {sku.meta}
                        </p>
                      </td>
                      <td className="whitespace-nowrap">
                        <StatusDot tone={sku.issueTone}>
                          {sku.issueLabel}
                        </StatusDot>
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums text-subtle">
                        {formatVnd(sku.costVnd)}
                      </td>
                      <td className="pr-5! text-right">
                        <ArrowRight className="inline h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-border/75 px-5 py-6 text-xs text-muted">
              {lang === "en"
                ? "All SKUs are priced and well stocked."
                : "Toàn bộ SKU đều đã có giá bán và tồn kho ổn định."}
            </div>
          )}
        </section>
      </div>

      {/* Boutique Margin & Metric Guide Modal */}
      <Modal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        size="lg"
        title={
          lang === "en"
            ? "Boutique Margin & Metric Guide"
            : "Cẩm nang đọc chỉ số Tốt / Xấu"
        }
        subtitle={
          lang === "en"
            ? "Practical benchmarks for running a healthy fashion boutique."
            : "Mốc tham chiếu thực tế cho chủ shop thời trang mới mở."
        }
      >
        <div className="space-y-4 text-xs text-subtle">
          <div className="rounded-xl border border-border/80 bg-surface-subtle/55 p-4">
            <p className="font-semibold text-foreground">
              {lang === "en"
                ? "Margin % vs Markup %"
                : "Lưu ý dễ nhầm nhất: Biên lợi nhuận (Margin) khác Tỷ lệ cộng giá (Markup)"}
            </p>
            <p className="mt-1 leading-relaxed">
              {lang === "en"
                ? "Unit cost 150,000 ₫, retail price 300,000 ₫ (×2): Markup is 100%, but Gross Margin is (300k − 150k) ÷ 300k = 50%. Always track Margin % because discounts come off the selling price."
                : "Ví dụ: Áo nhập vốn 150.000 ₫, bán 300.000 ₫ (nhân đôi). Tỷ lệ cộng giá là 100%, nhưng Biên lợi nhuận gộp thực tế là (300k − 150k) ÷ 300k = 50%. Luôn theo dõi Biên % vì mọi chương trình giảm giá đều trừ trên giá bán."}
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border/80">
            <table className="atelier-table-sm">
              <thead>
                <tr>
                  <th>{lang === "en" ? "Metric" : "Chỉ số"}</th>
                  <th className="text-emerald-700 dark:text-emerald-400">
                    {lang === "en" ? "Good" : "Tốt (An toàn)"}
                  </th>
                  <th className="text-amber-700 dark:text-amber-400">
                    {lang === "en" ? "Watch" : "Cần chú ý"}
                  </th>
                  <th className="text-rose-600 dark:text-rose-400">
                    {lang === "en" ? "Risky" : "Xấu / Rủi ro"}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="whitespace-nowrap font-medium text-foreground">
                    {lang === "en" ? "Gross Margin %" : "Biên lợi nhuận gộp"}
                  </td>
                  <td>
                    <strong>45% – 65%+</strong>{" "}
                    {lang === "en"
                      ? "(covers ads, bags, discounts)"
                      : "(đủ bù bao bì, ship, giảm giá & lãi ròng)"}
                  </td>
                  <td>
                    <strong>30% – 44%</strong>{" "}
                    {lang === "en"
                      ? "(fast basics only)"
                      : "(chỉ ổn nếu xoay vòng nhanh)"}
                  </td>
                  <td>
                    <strong>&lt; 30%</strong>{" "}
                    {lang === "en"
                      ? "(risky with discounts)"
                      : "(dễ lỗ khi chạy khuyến mãi / xả tồn)"}
                  </td>
                </tr>
                <tr>
                  <td className="whitespace-nowrap font-medium text-foreground">
                    {lang === "en"
                      ? "Operating cost / Revenue"
                      : "Chi phí ngoài / Doanh thu"}
                  </td>
                  <td>
                    <strong>&lt; 15%</strong>{" "}
                    {lang === "en"
                      ? "(lean home shop)"
                      : "(gọn nhẹ cho shop tại gia)"}
                  </td>
                  <td>
                    <strong>15% – 25%</strong>
                  </td>
                  <td>
                    <strong>&gt; 25%</strong>{" "}
                    {lang === "en"
                      ? "(eating into net profit)"
                      : "(chi phí đang ăn mòn hết lãi)"}
                  </td>
                </tr>
                <tr>
                  <td className="whitespace-nowrap font-medium text-foreground">
                    {lang === "en"
                      ? "Batch sell-through"
                      : "Thu hồi vốn đợt hàng"}
                  </td>
                  <td>
                    {lang === "en"
                      ? "Break even at ~50–60% sold"
                      : "Bán được ~50–60% số áo là hoà vốn đợt nhập"}
                  </td>
                  <td>
                    {lang === "en"
                      ? "Needs 70–80% sold"
                      : "Phải bán 70–80% mới hoà vốn"}
                  </td>
                  <td>
                    {lang === "en"
                      ? "Leftover sizes tie up cash"
                      : "Ôm tồn nhiều size lẻ, kẹt dòng tiền nhập đợt mới"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </Modal>
    </div>
  );
}
