import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  DateRangeFilter,
  DateRangeValue,
  rangeFromPreset,
} from "@/components/ui/DateRangeFilter";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { StatsStrip } from "@/components/ui/StatsStrip";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
  useTableSort,
} from "@/components/ui/TableControls";
import { useToast } from "@/components/ui/Toast";
import {
  CashflowEntry,
  CashflowResponse,
  createCashflowEntry,
  deleteCashflowEntry,
  listCashflow,
} from "@/features/cashflow/api";
import { extractErrorMessage, formatShortDate, formatVnd, parseVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import { getCached, setCached } from "@/lib/viewCache";

const CATEGORIES = [
  { id: "packaging", vi: "Bao bì / Túi gói", en: "Packaging" },
  { id: "marketing", vi: "Quảng cáo / Live", en: "Marketing" },
  { id: "shipping_extra", vi: "Phí ship phát sinh", en: "Extra shipping" },
  { id: "refund_supplier", vi: "Hoàn tiền từ shop TQ", en: "Supplier refund" },
  { id: "capital", vi: "Bổ sung vốn / Rút lãi", en: "Capital / Draw" },
  { id: "rent", vi: "Mặt bằng / Điện nước", en: "Utilities / Space" },
  { id: "calculator", vi: "Từ máy tính công thức", en: "From calculator" },
  { id: "other", vi: "Khác", en: "Other" },
];

function categoryLabel(cat: string, lang: "vi" | "en"): string {
  if (cat === "retail_sale") return lang === "en" ? "Retail sale" : "Bán lẻ tại shop";
  if (cat === "purchase_import") return lang === "en" ? "Import order" : "Nhập hàng lô";
  const found = CATEGORIES.find((c) => c.id === cat);
  if (found) return lang === "en" ? found.en : found.vi;
  return cat;
}

export function CashflowView() {
  const { lang } = useI18n();
  const toast = useToast();
  const { sort, toggleSort } = useTableSort();
  const cachedCf = getCached<CashflowResponse>("cashflow:all:all");
  const [data, setData] = useState<CashflowResponse | null>(cachedCf ?? null);
  const [loading, setLoading] = useState(!cachedCf);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "manual" | "sales_order" | "purchase_order"
  >("all");
  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    rangeFromPreset("all")
  );
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [entryType, setEntryType] = useState<"income" | "expense">("expense");
  const [category, setCategory] = useState("packaging");
  const [amountInput, setAmountInput] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CashflowEntry | null>(null);

  const cfColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "date", label: lang === "en" ? "Date" : "Ngày", defaultWidth: 110, minWidth: 85 },
      { key: "type", label: lang === "en" ? "Type" : "Loại", defaultWidth: 96, minWidth: 76 },
      { key: "category", label: lang === "en" ? "Category" : "Danh mục", defaultWidth: 165, minWidth: 110, locked: true },
      { key: "source", label: lang === "en" ? "Source" : "Nguồn", defaultWidth: 145, minWidth: 100 },
      { key: "note", label: lang === "en" ? "Note" : "Diễn giải", defaultWidth: 240, minWidth: 120 },
      { key: "amount", label: lang === "en" ? "Amount" : "Số tiền", defaultWidth: 145, minWidth: 105, align: "right" },
    ],
    [lang]
  );
  const cfLayout = useTableLayout("cashflow_ledger", cfColumnSpecs);

  const loadData = useCallback(async () => {
    const cacheKey = `cashflow:${typeFilter}:${sourceFilter}:${dateRange.from ?? ""}:${dateRange.to ?? ""}`;
    if (!getCached(cacheKey)) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await listCashflow(
        typeFilter,
        sourceFilter,
        dateRange.from,
        dateRange.to
      );
      setCached(cacheKey, res);
      if (typeFilter === "all" && sourceFilter === "all" && dateRange.preset === "all") {
        setCached("cashflow:all:all", res);
      }
      setData(res);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, sourceFilter, dateRange.preset, dateRange.from, dateRange.to]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    function onNew() {
      setShowForm(true);
    }
    function onSearch() {
      searchRef.current?.focus();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && showForm) {
        setShowForm(false);
      }
    }
    window.addEventListener("emxinh:new", onNew);
    window.addEventListener("emxinh:search", onSearch);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("emxinh:new", onNew);
      window.removeEventListener("emxinh:search", onSearch);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showForm]);

  const filteredEntries = useMemo(() => {
    const list = data?.entries ?? [];
    const q = search.trim().toLowerCase();
    const matched = !q
      ? list
      : list.filter((e) => {
          const catText = categoryLabel(e.category, lang).toLowerCase();
          return (
            catText.includes(q) ||
            (e.note ?? "").toLowerCase().includes(q) ||
            e.occurred_at.toLowerCase().includes(q)
          );
        });
    if (!sort) return matched;
    const mul = sort.dir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      switch (sort.key) {
        case "date":
          return a.occurred_at.localeCompare(b.occurred_at) * mul;
        case "type":
          return a.entry_type.localeCompare(b.entry_type) * mul;
        case "category":
          return categoryLabel(a.category, lang).localeCompare(categoryLabel(b.category, lang)) * mul;
        case "source":
          return a.source.localeCompare(b.source) * mul;
        case "amount": {
          const sa = a.entry_type === "income" ? a.amount_vnd : -a.amount_vnd;
          const sb = b.entry_type === "income" ? b.amount_vnd : -b.amount_vnd;
          return (sa - sb) * mul;
        }
        default:
          return 0;
      }
    });
  }, [data, search, lang, sort]);

  const visibleSummary = useMemo(() => {
    if (!search.trim() && data) {
      return {
        income: data.summary.total_income_vnd,
        expense: data.summary.total_expense_vnd,
        net: data.summary.net_cashflow_vnd,
      };
    }
    let income = 0;
    let expense = 0;
    for (const e of filteredEntries) {
      if (e.entry_type === "income") income += e.amount_vnd;
      else expense += e.amount_vnd;
    }
    return { income, expense, net: income - expense };
  }, [data, filteredEntries, search]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const amountVnd = parseVnd(amountInput);
    if (amountVnd <= 0) {
      setError(
        lang === "en" ? "Amount must be greater than 0." : "Số tiền phải lớn hơn 0."
      );
      return;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await createCashflowEntry({
        entry_type: entryType,
        category,
        amount_vnd: amountVnd,
        occurred_at: occurredAt.trim() || null,
        note: note.trim() || null,
      });
      setAmountInput("");
      setNote("");
      setOccurredAt("");
      setShowForm(false);
      setFeedback(null);
      toast.success(
        lang === "en"
          ? "Cashflow entry recorded."
          : "Đã ghi nhận khoản thu chi mới."
      );
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entry: CashflowEntry) {
    if (entry.source !== "manual") return;
    setError(null);
    setFeedback(null);
    try {
      await deleteCashflowEntry(entry.id);
      setFeedback(null);
      toast.success(lang === "en" ? "Entry deleted." : "Đã xoá khoản thu chi.");
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  const parsedPreview = parseVnd(amountInput);

  return (
    <div className="space-y-4">
      <PageHeader
        title={lang === "en" ? "Cashflow Ledger" : "Sổ thu chi"}
        subtitle={
          lang === "en"
            ? "Auto-synced with retail sales and import orders, plus manual operating entries."
            : "Tự động tổng hợp từ đơn bán lẻ & đơn nhập hàng, kèm các khoản thu chi ngoài phát sinh."
        }
        actions={
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{lang === "en" ? "Add entry" : "Ghi thu chi"}</span>
          </button>
        }
      />

      {/* Unified hairline KPI Strip */}
      <StatsStrip
        columns={3}
        items={[
          {
            label: lang === "en" ? "Total Income" : "Tổng Thu",
            value: `+${formatVnd(visibleSummary.income)}`,
            valueClassName: "text-emerald-700 dark:text-emerald-400",
            icon: <ArrowDownLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />,
            sub:
              data && !search.trim()
                ? `${lang === "en" ? "Retail" : "Bán lẻ"}: ${formatVnd(data.summary.sales_income_vnd)} · ${lang === "en" ? "Manual" : "Thủ công"}: ${formatVnd(data.summary.manual_income_vnd)}`
                : undefined,
          },
          {
            label: lang === "en" ? "Total Expense" : "Tổng Chi",
            value: `-${formatVnd(visibleSummary.expense)}`,
            valueClassName: "text-rose-700 dark:text-rose-400",
            icon: <ArrowUpRight className="h-4 w-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />,
            sub:
              data && !search.trim()
                ? `${lang === "en" ? "Imports" : "Nhập hàng"}: ${formatVnd(data.summary.purchase_expense_vnd)} · ${lang === "en" ? "Manual" : "Thủ công"}: ${formatVnd(data.summary.manual_expense_vnd)}`
                : undefined,
          },
          {
            label: lang === "en" ? "Net Cashflow" : "Dòng tiền ròng",
            value: `${visibleSummary.net >= 0 ? "+" : ""}${formatVnd(visibleSummary.net)}`,
            valueClassName:
              visibleSummary.net >= 0
                ? "text-foreground"
                : "text-rose-700 dark:text-rose-400",
            icon: <Wallet className="h-4 w-4 text-accent" strokeWidth={1.75} />,
            sub: `${filteredEntries.length} ${lang === "en" ? "entries matching filter" : "giao dịch theo bộ lọc"}`,
          },
        ]}
      />

      {error && <AlertBanner tone="error">{error}</AlertBanner>}
      {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

      {/* Create Manual Cashflow Modal */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        size="lg"
        title={
          lang === "en"
            ? "New manual cashflow entry"
            : "Ghi khoản thu / chi thủ công"
        }
        headerActions={
          <div className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5">
            <button
              type="button"
              onClick={() => setEntryType("expense")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                entryType === "expense"
                  ? "bg-surface text-rose-700 shadow-xs dark:text-rose-400"
                  : "text-muted"
              }`}
            >
              {lang === "en" ? "Expense (-)" : "Khoản Chi (-)"}
            </button>
            <button
              type="button"
              onClick={() => setEntryType("income")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                entryType === "income"
                  ? "bg-surface text-emerald-700 shadow-xs dark:text-emerald-400"
                  : "text-muted"
              }`}
            >
              {lang === "en" ? "Income (+)" : "Khoản Thu (+)"}
            </button>
          </div>
        }
      >
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5 text-xs">
              <span className="block h-4 font-medium text-muted">
                {lang === "en" ? "Category" : "Danh mục"}
              </span>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === "en" ? c.en : c.vi}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5 text-xs">
              <span className="flex h-4 items-center justify-between font-medium text-muted">
                <span>{lang === "en" ? "Amount (₫)" : "Số tiền (₫)"}</span>
                {parsedPreview > 0 && (
                  <span className="font-mono text-[11px] text-accent">
                    {formatVnd(parsedPreview)}
                  </span>
                )}
              </span>
              <Input
                type="text"
                inputMode="numeric"
                required
                placeholder="150000"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <span className="block h-4 font-medium text-muted">
                {lang === "en" ? "Date" : "Ngày phát sinh"}
              </span>
              <DateTimePicker
                mode="date"
                value={occurredAt}
                onChange={setOccurredAt}
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <span className="block h-4 font-medium text-muted">
                {lang === "en" ? "Note" : "Diễn giải"}
              </span>
              <Input
                type="text"
                placeholder={lang === "en" ? "e.g., Zip bags" : "VD: Mua túi zip & tag mác"}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2 border-t border-border pt-3.5">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Cancel" : "Huỷ"}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-accent inline-flex h-8 items-center rounded-md px-3.5 text-xs font-medium disabled:opacity-50"
            >
              {saving
                ? lang === "en"
                  ? "Saving..."
                  : "Đang lưu..."
                : lang === "en"
                  ? "Save entry"
                  : "Lưu giao dịch"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-9 items-center rounded-md border border-border bg-surface-subtle p-0.5 text-xs">
              {(["all", "income", "expense"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`inline-flex h-full items-center rounded-[5px] px-2.5 font-medium transition-colors ${
                    typeFilter === t
                      ? "bg-surface text-foreground shadow-2xs"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {t === "all"
                    ? lang === "en"
                      ? "All"
                      : "Tất cả"
                    : t === "income"
                      ? lang === "en"
                        ? "Income"
                        : "Thu"
                      : lang === "en"
                        ? "Expense"
                        : "Chi"}
                </button>
              ))}
            </div>

            <div className="w-40">
              <Select
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(
                    e.target.value as "all" | "manual" | "sales_order" | "purchase_order"
                  )
                }
              >
                <option value="all">{lang === "en" ? "All sources" : "Tất cả nguồn"}</option>
                <option value="manual">{lang === "en" ? "Manual entries" : "Ghi thủ công"}</option>
                <option value="sales_order">{lang === "en" ? "Retail sales" : "Đơn bán lẻ"}</option>
                <option value="purchase_order">{lang === "en" ? "Import orders" : "Đơn nhập hàng"}</option>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                strokeWidth={1.75}
              />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === "en" ? "Search note, category (/)..." : "Tìm ghi chú, danh mục (/)..."}
                className="h-9 w-full rounded-md border border-border-strong bg-surface pl-8 pr-3 text-xs text-foreground outline-none focus:border-accent"
              />
            </div>
            <TableLayoutPicker layout={cfLayout} uiSize="default" />
          </div>
        </div>

        <DateRangeFilter value={dateRange} onChange={setDateRange} size="sm" />
      </div>

      {/* Ledger Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="max-h-[calc(100vh-330px)] overflow-auto">
          <table
            style={{ width: `${cfLayout.totalWidth + 44}px`, minWidth: "100%" }}
            className="table-fixed border-collapse text-left text-[13px]"
          >
            <TableColGroup layout={cfLayout} trailingActionWidth={44} />
            <thead className="sticky top-0 z-10 bg-surface-subtle">
              <tr className="border-b border-border text-xs font-medium text-muted">
                {cfLayout.visibleColumns.map((col) => (
                  <ResizableTh
                    key={col.key}
                    column={col}
                    layout={cfLayout}
                    draggingKey={dragCol}
                    onDragKeyChange={setDragCol}
                    sortable={col.key !== "note"}
                    sort={sort}
                    onSort={toggleSort}
                    className="px-3.5 py-2.5"
                  />
                ))}
                <th className="w-11 px-2 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={cfLayout.visibleColumns.length + 1} className="px-4 py-8 text-center text-muted">
                    {lang === "en" ? "Loading ledger..." : "Đang tải sổ thu chi..."}
                  </td>
                </tr>
              ) : filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={cfLayout.visibleColumns.length + 1} className="px-4 py-10 text-center text-muted">
                    {lang === "en"
                      ? "No cashflow entries yet. Record a manual entry or create a sale/import."
                      : "Chưa có giao dịch thu chi nào khớp bộ lọc."}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((row) => {
                  const isIncome = row.entry_type === "income";
                  return (
                    <tr
                      key={`${row.source}-${row.id}`}
                      className="transition hover:bg-surface-hover"
                    >
                      {cfLayout.visibleColumns.map((col) => {
                        switch (col.key) {
                          case "date":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-subtle tabular-nums">
                                {formatShortDate(row.occurred_at)}
                              </td>
                            );
                          case "type":
                            return (
                              <td key={col.key} className="whitespace-nowrap px-3.5 py-2.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                    isIncome
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                                      : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                                  }`}
                                >
                                  {isIncome ? (
                                    <ArrowDownLeft className="h-3 w-3" strokeWidth={2} />
                                  ) : (
                                    <ArrowUpRight className="h-3 w-3" strokeWidth={2} />
                                  )}
                                  {isIncome
                                    ? lang === "en"
                                      ? "Income"
                                      : "Thu"
                                    : lang === "en"
                                      ? "Expense"
                                      : "Chi"}
                                </span>
                              </td>
                            );
                          case "category":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 font-medium text-foreground">
                                {categoryLabel(row.category, lang)}
                              </td>
                            );
                          case "source":
                            return (
                              <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5">
                                <span className="rounded-md border border-border bg-surface-subtle px-1.5 py-0.5 text-[10.5px] text-muted">
                                  {row.source === "manual"
                                    ? lang === "en"
                                      ? "Manual"
                                      : "Thủ công"
                                    : row.source === "sales_order"
                                      ? lang === "en"
                                        ? "Auto · Sale"
                                        : "Tự động · Bán lẻ"
                                      : lang === "en"
                                        ? "Auto · Import"
                                        : "Tự động · Nhập hàng"}
                                </span>
                              </td>
                            );
                          case "note":
                            return (
                              <td
                                key={col.key}
                                title={row.note ?? undefined}
                                className="truncate px-3.5 py-2.5 text-subtle"
                              >
                                {row.note ?? "—"}
                              </td>
                            );
                          case "amount":
                            return (
                              <td
                                key={col.key}
                                className={`truncate whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums ${
                                  isIncome
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-rose-700 dark:text-rose-400"
                                }`}
                              >
                                {isIncome ? "+" : "-"}
                                {formatVnd(row.amount_vnd)}
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}
                      <td className="px-2 py-2.5 text-right">
                        {row.source === "manual" && (
                          <button
                            type="button"
                            onClick={() => setPendingDelete(row)}
                            title={lang === "en" ? "Delete manual entry" : "Xoá giao dịch thủ công"}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete != null}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const entry = pendingDelete;
          setPendingDelete(null);
          await handleDelete(entry);
        }}
        title={lang === "en" ? "Delete cashflow entry?" : "Xoá khoản thu chi?"}
        description={
          pendingDelete
            ? lang === "en"
              ? `Delete ${formatVnd(pendingDelete.amount_vnd)} (${pendingDelete.note || categoryLabel(pendingDelete.category, lang)})?`
              : `Xoá khoản ${formatVnd(pendingDelete.amount_vnd)} (${pendingDelete.note || categoryLabel(pendingDelete.category, lang)}) khỏi sổ thu chi?`
            : ""
        }
        confirmLabel={lang === "en" ? "Delete entry" : "Xoá giao dịch"}
      />
    </div>
  );
}
