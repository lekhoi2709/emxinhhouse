import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import {
  DateRangeFilter,
  DateRangeValue,
  rangeFromPreset,
} from "@/components/ui/DateRangeFilter";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavSection, WorkspaceId } from "@/components/ui/Sidebar";
import { StatsStrip } from "@/components/ui/StatsStrip";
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

function statusPillClasses(status: HealthStatus): string {
  switch (status) {
    case "good":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300";
    case "caution":
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300";
    case "bad":
      return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300";
    default:
      return "border-border bg-surface-subtle text-muted";
  }
}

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

interface DashboardSnapshot {
  sales: SalesListResponse;
  inventory: InventoryResponse;
  cashflow: CashflowResponse;
  batches: BatchSummary[];
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { lang } = useI18n();
  const { prefs } = usePreferences();
  const cached = getCached<DashboardSnapshot>("dashboard");

  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    rangeFromPreset("all")
  );
  const [sales, setSales] = useState<SalesListResponse | null>(cached?.sales ?? null);
  const [inventory, setInventory] = useState<InventoryResponse | null>(cached?.inventory ?? null);
  const [cashflow, setCashflow] = useState<CashflowResponse | null>(cached?.cashflow ?? null);
  const [batches, setBatches] = useState<BatchSummary[]>(cached?.batches ?? []);
  const [loading, setLoading] = useState(!cached);
  const [mounted, setMounted] = useState(Boolean(cached));
  const [error, setError] = useState<string | null>(null);

  // Interactive chart states
  const [barMode, setBarMode] = useState<"sales" | "batches">("sales");
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const loadAll = useCallback(async (showSpinner = false) => {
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
  }, [prefs.lowStockThreshold, dateRange.preset, dateRange.from, dateRange.to]);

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
    const byDay = new Map<string, { label: string; primary: number; secondary: number }>();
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
      }));

    // Cashflow breakdown slices for Donut chart
    const cf = cashflow?.summary;
    const slices = [
      {
        id: "sales",
        label: lang === "en" ? "Retail sales" : "Bán lẻ",
        value: cf?.sales_income_vnd ?? 0,
        color: "#10b981",
      },
      {
        id: "imports",
        label: lang === "en" ? "Import orders" : "Nhập hàng",
        value: cf?.purchase_expense_vnd ?? 0,
        color: "#9f3b49",
      },
      {
        id: "opex",
        label: lang === "en" ? "Operating cost" : "Chi vận hành",
        value: cf?.manual_expense_vnd ?? 0,
        color: "#f59e0b",
      },
      {
        id: "other_in",
        label: lang === "en" ? "Other income" : "Thu khác",
        value: cf?.manual_income_vnd ?? 0,
        color: "#3b82f6",
      },
    ].filter((s) => s.value > 0);

    // Stock composition
    const totalSkus = inventory?.summary.total_skus ?? 0;
    const lowCount = inventory?.summary.low_stock_count ?? 0;
    const outCount = inventory?.summary.out_of_stock_count ?? 0;
    const healthyCount = Math.max(0, totalSkus - lowCount - outCount);

    return {
      rev,
      profit,
      actualMarginPct,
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
    };
  }, [sales, inventory, cashflow, batches, lang]);

  // Auto-switch bar chart to batches when there are no sales yet so chart is immediately alive!
  const activeSeries =
    barMode === "sales" && metrics.salesSeries.length > 0
      ? metrics.salesSeries
      : barMode === "batches"
        ? metrics.batchSeries
        : metrics.batchSeries;
  const effectiveBarMode =
    barMode === "sales" && metrics.salesSeries.length === 0 && metrics.batchSeries.length > 0
      ? "batches"
      : barMode;

  const maxBarVal = Math.max(
    1,
    ...activeSeries.map((d) => Math.max(d.primary, d.secondary))
  );

  // Semi-circle Gauge math (radius = 74, circumference half = pi * 74 ≈ 232.48)
  const gaugeR = 74;
  const halfCirc = Math.PI * gaugeR;
  const clampedMargin = Math.max(0, Math.min(100, metrics.effectiveMargin ?? 0));
  const needleAngle = -90 + (mounted ? (clampedMargin / 100) * 180 : 0);
  const mStatus = marginStatus(metrics.effectiveMargin);

  // Donut chart math
  const donutR = 54;
  const donutCirc = 2 * Math.PI * donutR;
  const donutTotal = metrics.slices.reduce((s, x) => s + x.value, 0);
  const activeSliceObj =
    metrics.slices.find((s) => s.id === hoveredSlice) ?? null;

  const cardClass =
    "rounded-xl border border-border bg-surface";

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
          : "—";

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
          <button
            type="button"
            onClick={() => void loadAll(true)}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            <span>{lang === "en" ? "Refresh" : "Làm mới"}</span>
          </button>
        }
      />

      <DateRangeFilter value={dateRange} onChange={setDateRange} size="sm" />

      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Unified Hairline KPI Strip — no duplicate margin badge (owned by Gauge below) */}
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
            valueClassName: "text-emerald-700 dark:text-emerald-400",
            sub:
              lang === "en"
                ? `COGS ${formatVnd(sales?.summary.total_cost_vnd ?? 0)}`
                : `Giá vốn ${formatVnd(sales?.summary.total_cost_vnd ?? 0)}`,
          },
          {
            label: lang === "en" ? "Net cashflow" : "Dòng tiền ròng",
            value: formatVnd(cashflow?.summary.net_cashflow_vnd ?? 0),
            valueClassName:
              (cashflow?.summary.net_cashflow_vnd ?? 0) >= 0
                ? "text-foreground"
                : "text-rose-600 dark:text-rose-400",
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

      {/* 2x2 Interactive Visual Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CHART 1: Semi-circle Animated Margin Gauge */}
        <section className={`${cardClass} flex flex-col justify-between p-5 lg:col-span-5`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {lang === "en" ? "Profit Margin" : "Biên lợi nhuận"}
            </h3>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(mStatus)}`}
            >
              {statusWord}
            </span>
          </div>

          <div className="my-2 flex flex-col items-center">
            <svg viewBox="0 0 200 116" className="w-full max-w-[240px] overflow-visible">
              {/* Background track */}
              <path
                d="M 26 100 A 74 74 0 0 1 174 100"
                fill="none"
                stroke="currentColor"
                strokeWidth="14"
                strokeLinecap="round"
                className="text-surface-subtle"
              />
              {/* 3 colored zone arcs: 0-30% Rose, 30-45% Amber, 45-100% Emerald */}
              <path
                d="M 26 100 A 74 74 0 0 1 174 100"
                fill="none"
                stroke="#fb7185"
                strokeWidth="14"
                strokeDasharray={`${halfCirc * 0.29} ${halfCirc}`}
                strokeDashoffset={0}
                opacity={0.85}
              />
              <path
                d="M 26 100 A 74 74 0 0 1 174 100"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="14"
                strokeDasharray={`${halfCirc * 0.14} ${halfCirc}`}
                strokeDashoffset={-halfCirc * 0.3}
                opacity={0.9}
              />
              <path
                d="M 26 100 A 74 74 0 0 1 174 100"
                fill="none"
                stroke="#10b981"
                strokeWidth="14"
                strokeDasharray={`${halfCirc * 0.54} ${halfCirc}`}
                strokeDashoffset={-halfCirc * 0.45}
                opacity={0.9}
              />

              {/* Animated Needle */}
              <g
                style={{
                  transformOrigin: "100px 100px",
                  transform: `rotate(${needleAngle}deg)`,
                  transition: "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <line
                  x1="100"
                  y1="100"
                  x2="100"
                  y2="34"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  className="text-foreground"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="5"
                  fill="currentColor"
                  className="text-foreground"
                />
              </g>
            </svg>

            <p className="-mt-1 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.effectiveMargin != null ? `${metrics.effectiveMargin}%` : "—"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {metrics.actualMarginPct != null
                ? lang === "en"
                  ? `Realized across ${sales?.summary.order_count ?? 0} order(s)`
                  : `Thực tế từ ${sales?.summary.order_count ?? 0} đơn đã bán`
                : metrics.effectiveMargin != null
                  ? lang === "en"
                    ? "Estimated from priced SKUs"
                    : "Ước tính từ các SKU đã đặt giá"
                  : lang === "en"
                    ? "Set sale prices to track margin"
                    : "Đặt giá bán để theo dõi biên lãi"}
            </p>
            <div className="mt-2 flex items-center gap-3 text-[11px] text-muted tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                &lt;30%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                30–44%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                ≥45%
              </span>
            </div>
          </div>
        </section>

        {/* CHART 2: Interactive Animated Bar Chart (Sales Trend / Batches Spend) */}
        <section className={`${cardClass} flex flex-col justify-between p-5 lg:col-span-7`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {effectiveBarMode === "sales"
                ? lang === "en"
                  ? "Revenue & Profit"
                  : "Doanh thu & Lợi nhuận"
                : lang === "en"
                  ? "Import Batches Spend"
                  : "Giá trị các đợt nhập"}
            </h3>
            <div className="inline-flex h-8 items-center rounded-md border border-border bg-surface-subtle p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBarMode("sales")}
                className={`inline-flex h-full items-center rounded-[5px] px-2.5 font-medium transition-colors ${
                  effectiveBarMode === "sales"
                    ? "bg-surface text-foreground shadow-2xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? "Sales" : "Bán lẻ"}
              </button>
              <button
                type="button"
                onClick={() => setBarMode("batches")}
                className={`inline-flex h-full items-center rounded-[5px] px-2.5 font-medium transition-colors ${
                  effectiveBarMode === "batches"
                    ? "bg-surface text-foreground shadow-2xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? "Batches" : "Đợt nhập"}
              </button>
            </div>
          </div>

          {/* Live Hover Readout Strip */}
          <div className="mt-2 flex h-5 items-center justify-between text-xs tabular-nums">
            {hoveredBarIdx != null && activeSeries[hoveredBarIdx] ? (
              <div className="flex items-center gap-3">
                <span className="font-semibold text-foreground">
                  {activeSeries[hoveredBarIdx].label}
                </span>
                <span className="text-accent">
                  {effectiveBarMode === "sales" ? "DT" : "Hàng"}:{" "}
                  {formatVnd(activeSeries[hoveredBarIdx].primary)}
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  {effectiveBarMode === "sales" ? "Lãi" : "Ship"}:{" "}
                  {formatVnd(activeSeries[hoveredBarIdx].secondary)}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-3 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[var(--accent)]" />
                  {effectiveBarMode === "sales"
                    ? lang === "en"
                      ? "Revenue"
                      : "Doanh thu"
                    : lang === "en"
                      ? "Goods"
                      : "Tiền hàng"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                  {effectiveBarMode === "sales"
                    ? lang === "en"
                      ? "Profit"
                      : "Lãi gộp"
                    : lang === "en"
                      ? "Transit ship"
                      : "Ship TC"}
                </span>
              </div>
            )}
          </div>

          {/* Animated Bars */}
          {activeSeries.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-xs text-muted">
              {lang === "en" ? "No data yet" : "Chưa có dữ liệu"}
            </div>
          ) : (
            <div className="mt-3 flex h-44 items-end gap-3 border-b border-border pb-2">
              {activeSeries.map((pt, idx) => {
                const h1 = mounted
                  ? Math.max(4, Math.round((pt.primary / maxBarVal) * 100))
                  : 0;
                const h2 = mounted
                  ? Math.max(
                      pt.secondary > 0 ? 4 : 0,
                      Math.round((pt.secondary / maxBarVal) * 100)
                    )
                  : 0;
                const active = hoveredBarIdx === idx;
                return (
                  <div
                    key={`${pt.label}-${idx}`}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onMouseLeave={() => setHoveredBarIdx(null)}
                    className={`flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1.5 rounded-lg px-1 pt-2 transition-colors ${
                      active ? "bg-surface-subtle" : ""
                    }`}
                  >
                    <span className="text-[10px] font-medium tabular-nums text-muted">
                      {shortMoney(pt.primary)}
                    </span>
                    <div className="flex h-full w-full max-w-[44px] items-end justify-center gap-1">
                      <div
                        style={{ height: `${h1}%` }}
                        className="w-1/2 rounded-t-sm bg-[var(--accent)] transition-all duration-500 ease-out"
                      />
                      <div
                        style={{ height: `${h2}%` }}
                        className="w-1/2 rounded-t-sm bg-emerald-500/85 transition-all duration-500 ease-out"
                      />
                    </div>
                    <span className="max-w-full truncate text-[10.5px] font-medium text-subtle">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* CHART 3: Interactive Donut Chart (Cashflow Mix) */}
        <section className={`${cardClass} p-5 lg:col-span-5`}>
          <h3 className="text-sm font-semibold text-foreground">
            {lang === "en" ? "Cashflow Mix" : "Cơ cấu dòng tiền"}
          </h3>

          {metrics.slices.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-xs text-muted">
              {lang === "en" ? "No cashflow yet" : "Chưa có giao dịch thu chi"}
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4 sm:flex-nowrap">
              <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
                <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                  <circle
                    cx="70"
                    cy="70"
                    r={donutR}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="16"
                    className="text-surface-subtle"
                  />
                  {(() => {
                    let offset = 0;
                    return metrics.slices.map((s) => {
                      const pct = donutTotal > 0 ? s.value / donutTotal : 0;
                      const len = mounted ? pct * donutCirc : 0;
                      const curOffset = offset;
                      offset += pct * donutCirc;
                      const isHov = hoveredSlice === s.id;
                      return (
                        <circle
                          key={s.id}
                          cx="70"
                          cy="70"
                          r={donutR}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={isHov ? 20 : 16}
                          strokeDasharray={`${Math.max(0, len - 2)} ${donutCirc}`}
                          strokeDashoffset={-curOffset}
                          onMouseEnter={() => setHoveredSlice(s.id)}
                          onMouseLeave={() => setHoveredSlice(null)}
                          className="cursor-pointer transition-all duration-500 ease-out"
                        />
                      );
                    });
                  })()}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] text-muted">
                    {activeSliceObj
                      ? activeSliceObj.label
                      : lang === "en"
                        ? "Total"
                        : "Tổng luân chuyển"}
                  </span>
                  <span className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
                    {shortMoney(activeSliceObj ? activeSliceObj.value : donutTotal)}
                  </span>
                </div>
              </div>

              <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
                {metrics.slices.map((s) => {
                  const pct =
                    donutTotal > 0 ? Math.round((s.value / donutTotal) * 100) : 0;
                  const isHov = hoveredSlice === s.id;
                  return (
                    <li
                      key={s.id}
                      onMouseEnter={() => setHoveredSlice(s.id)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 transition-colors ${
                        isHov ? "bg-surface-subtle" : ""
                      }`}
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="truncate text-subtle">
                          {s.label}
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-foreground">
                        {pct}%
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {/* CHART 4: Stock Distribution Bar + Interactive Alert Tiles */}
        <section className={`${cardClass} flex flex-col justify-between p-5 lg:col-span-7`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {lang === "en" ? "Stock & Pricing Health" : "Sức khoẻ tồn kho & định giá"}
            </h3>
            <span className="text-xs tabular-nums text-muted">
              {metrics.totalSkus} SKU
            </span>
          </div>

          {/* Segmented Animated Stock Bar */}
          <div className="my-3 space-y-2">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-subtle">
              {metrics.totalSkus > 0 && (
                <>
                  <div
                    style={{
                      width: mounted
                        ? `${(metrics.healthyCount / metrics.totalSkus) * 100}%`
                        : "0%",
                    }}
                    className="bg-emerald-500 transition-all duration-700 ease-out"
                    title={`${metrics.healthyCount} ổn định`}
                  />
                  <div
                    style={{
                      width: mounted
                        ? `${(metrics.lowCount / metrics.totalSkus) * 100}%`
                        : "0%",
                    }}
                    className="bg-amber-400 transition-all duration-700 ease-out"
                    title={`${metrics.lowCount} sắp hết`}
                  />
                  <div
                    style={{
                      width: mounted
                        ? `${(metrics.outCount / metrics.totalSkus) * 100}%`
                        : "0%",
                    }}
                    className="bg-muted/60 transition-all duration-700 ease-out"
                    title={`${metrics.outCount} hết hàng`}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] tabular-nums text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {lang === "en" ? "In stock" : "Còn đủ"}: <strong>{metrics.healthyCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                {lang === "en" ? "Low" : "Sắp hết"}: <strong>{metrics.lowCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-muted/60" />
                {lang === "en" ? "Out" : "Hết hàng"}: <strong>{metrics.outCount}</strong>
              </span>
            </div>
          </div>

          {/* 3 Clickable Action Tiles — deep-link directly into pre-filtered Inventory */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCached("inventory:initial_price_filter", "thin_margin");
                onNavigate("inventory", "warehouse");
              }}
              className="group rounded-lg border border-border bg-surface-subtle p-3 text-left transition hover:border-rose-300 dark:hover:border-rose-800"
            >
              <p className="text-[11px] text-muted">
                {lang === "en" ? "Margin <30%" : "Biên < 30%"}
              </p>
              <div className="mt-1 flex items-center justify-between">
                <span
                  className={`text-lg font-semibold tabular-nums ${
                    metrics.thinMarginCount > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {metrics.thinMarginCount}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setCached("inventory:initial_price_filter", "unpriced");
                onNavigate("inventory", "warehouse");
              }}
              className="group rounded-lg border border-border bg-surface-subtle p-3 text-left transition hover:border-amber-300 dark:hover:border-amber-800"
            >
              <p className="text-[11px] text-muted">
                {lang === "en" ? "Unpriced" : "Chưa có giá"}
              </p>
              <div className="mt-1 flex items-center justify-between">
                <span
                  className={`text-lg font-semibold tabular-nums ${
                    metrics.unpricedCount > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {metrics.unpricedCount}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("inventory", "warehouse")}
              className="group rounded-lg border border-border bg-surface-subtle p-3 text-left transition hover:border-border-strong"
            >
              <p className="text-[11px] text-muted">
                {lang === "en" ? "Low / Out" : "Sắp / Hết"}
              </p>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {metrics.lowCount + metrics.outCount}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          </div>
        </section>
      </div>

      {/* Collapsible Guide (Cẩm nang đọc chỉ số) */}
      <section className={cardClass}>
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
            <BookOpen className="h-4 w-4 text-accent" strokeWidth={1.75} />
            {lang === "en"
              ? "Boutique Margin & Metric Guide"
              : "Cẩm nang đọc chỉ số Tốt / Xấu cho chủ shop thời trang mới mở"}
          </span>
          {guideOpen ? (
            <ChevronUp className="h-4 w-4 text-muted" strokeWidth={1.75} />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted" strokeWidth={1.75} />
          )}
        </button>

        {guideOpen && (
          <div className="space-y-4 border-t border-border px-5 py-4 text-xs text-subtle">
            <div className="rounded-lg bg-surface-subtle p-3">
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

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] text-muted">
                    <th className="py-2 pr-4 font-medium">
                      {lang === "en" ? "Metric" : "Chỉ số"}
                    </th>
                    <th className="py-2 pr-4 font-medium text-emerald-700 dark:text-emerald-400">
                      {lang === "en" ? "Good" : "Tốt (An toàn)"}
                    </th>
                    <th className="py-2 pr-4 font-medium text-amber-700 dark:text-amber-400">
                      {lang === "en" ? "Watch" : "Cần chú ý"}
                    </th>
                    <th className="py-2 font-medium text-rose-600 dark:text-rose-400">
                      {lang === "en" ? "Risky" : "Xấu / Rủi ro"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-foreground">
                      {lang === "en" ? "Gross Margin %" : "Biên lợi nhuận gộp"}
                    </td>
                    <td className="py-2.5 pr-4">
                      <strong>45% – 65%+</strong>{" "}
                      {lang === "en"
                        ? "(covers ads, bags, discounts)"
                        : "(đủ bù bao bì, ship, giảm giá & lãi ròng)"}
                    </td>
                    <td className="py-2.5 pr-4">
                      <strong>30% – 44%</strong>{" "}
                      {lang === "en" ? "(fast basics only)" : "(chỉ ổn nếu xoay vòng nhanh)"}
                    </td>
                    <td className="py-2.5">
                      <strong>&lt; 30%</strong>{" "}
                      {lang === "en" ? "(risky with discounts)" : "(dễ lỗ khi chạy khuyến mãi / xả tồn)"}
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-foreground">
                      {lang === "en" ? "Operating cost / Revenue" : "Chi phí ngoài / Doanh thu"}
                    </td>
                    <td className="py-2.5 pr-4">
                      <strong>&lt; 15%</strong>{" "}
                      {lang === "en" ? "(lean home shop)" : "(gọn nhẹ cho shop tại gia)"}
                    </td>
                    <td className="py-2.5 pr-4">
                      <strong>15% – 25%</strong>
                    </td>
                    <td className="py-2.5">
                      <strong>&gt; 25%</strong>{" "}
                      {lang === "en" ? "(eating into net profit)" : "(chi phí đang ăn mòn hết lãi)"}
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-foreground">
                      {lang === "en" ? "Batch sell-through" : "Thu hồi vốn đợt hàng"}
                    </td>
                    <td className="py-2.5 pr-4">
                      {lang === "en"
                        ? "Break even at ~50–60% sold"
                        : "Bán được ~50–60% số áo là hoà vốn đợt nhập"}
                    </td>
                    <td className="py-2.5 pr-4">
                      {lang === "en" ? "Needs 70–80% sold" : "Phải bán 70–80% mới hoà vốn"}
                    </td>
                    <td className="py-2.5">
                      {lang === "en"
                        ? "Leftover sizes tie up cash"
                        : "Ôm tồn nhiều size lẻ, kẹt dòng tiền nhập đợt mới"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
