import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  CashflowEntry,
  CashflowResponse,
  createCashflowEntry,
  deleteCashflowEntry,
  listCashflow,
} from "@/features/cashflow/api";
import { extractErrorMessage, formatShortDate, formatVnd, parseVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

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
  const [data, setData] = useState<CashflowResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "manual" | "sales_order" | "purchase_order"
  >("all");
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [entryType, setEntryType] = useState<"income" | "expense">("expense");
  const [category, setCategory] = useState("packaging");
  const [amountInput, setAmountInput] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listCashflow(typeFilter, sourceFilter);
      setData(res);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, sourceFilter]);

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
    if (!q) return list;
    return list.filter((e) => {
      const catText = categoryLabel(e.category, lang).toLowerCase();
      return (
        catText.includes(q) ||
        (e.note ?? "").toLowerCase().includes(q) ||
        e.occurred_at.toLowerCase().includes(q)
      );
    });
  }, [data, search, lang]);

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
      setFeedback(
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
      setFeedback(lang === "en" ? "Entry deleted." : "Đã xoá khoản thu chi.");
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  const parsedPreview = parseVnd(amountInput);

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
            {lang === "en" ? "Cashflow Ledger" : "Sổ thu chi"}
          </h2>
          <p className="mt-0.5 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {lang === "en"
              ? "Auto-synced with retail sales and import orders, plus manual operating entries."
              : "Tự động tổng hợp từ đơn bán lẻ & đơn nhập hàng, kèm các khoản thu chi ngoài phát sinh."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors"
        >
          {showForm ? (
            <>
              <X className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{lang === "en" ? "Close" : "Đóng"}</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{lang === "en" ? "Add entry" : "Ghi thu chi"}</span>
            </>
          )}
        </button>
      </header>

      {/* Reconciled KPI Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e7e2dc] bg-white px-4 py-3.5 dark:border-[#2c2925] dark:bg-[#191816]">
          <div className="flex items-center justify-between text-xs text-[#6f6861] dark:text-[#9c948b]">
            <span>{lang === "en" ? "Total Income" : "Tổng Thu"}</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
          </div>
          <p className="mt-1.5 text-xl font-semibold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
            +{formatVnd(visibleSummary.income)}
          </p>
          {data && !search.trim() && (
            <p className="mt-1 text-[11px] text-[#8a8279] tabular-nums dark:text-[#867e75]">
              {lang === "en" ? "Retail" : "Bán lẻ"}: {formatVnd(data.summary.sales_income_vnd)} ·{" "}
              {lang === "en" ? "Manual" : "Thủ công"}: {formatVnd(data.summary.manual_income_vnd)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#e7e2dc] bg-white px-4 py-3.5 dark:border-[#2c2925] dark:bg-[#191816]">
          <div className="flex items-center justify-between text-xs text-[#6f6861] dark:text-[#9c948b]">
            <span>{lang === "en" ? "Total Expense" : "Tổng Chi"}</span>
            <ArrowUpRight className="h-4 w-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
          </div>
          <p className="mt-1.5 text-xl font-semibold tracking-tight text-rose-700 tabular-nums dark:text-rose-400">
            -{formatVnd(visibleSummary.expense)}
          </p>
          {data && !search.trim() && (
            <p className="mt-1 text-[11px] text-[#8a8279] tabular-nums dark:text-[#867e75]">
              {lang === "en" ? "Imports" : "Nhập hàng"}: {formatVnd(data.summary.purchase_expense_vnd)} ·{" "}
              {lang === "en" ? "Manual" : "Thủ công"}: {formatVnd(data.summary.manual_expense_vnd)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#e7e2dc] bg-white px-4 py-3.5 dark:border-[#2c2925] dark:bg-[#191816]">
          <div className="flex items-center justify-between text-xs text-[#6f6861] dark:text-[#9c948b]">
            <span>{lang === "en" ? "Net Cashflow" : "Dòng tiền ròng"}</span>
            <Wallet className="h-4 w-4 text-accent" strokeWidth={1.75} />
          </div>
          <p
            className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums ${
              visibleSummary.net >= 0
                ? "text-[#1f1d1b] dark:text-[#f5f2ee]"
                : "text-rose-700 dark:text-rose-400"
            }`}
          >
            {visibleSummary.net >= 0 ? "+" : ""}
            {formatVnd(visibleSummary.net)}
          </p>
          <p className="mt-1 text-[11px] text-[#8a8279] dark:text-[#867e75]">
            {filteredEntries.length} {lang === "en" ? "entries matching filter" : "giao dịch theo bộ lọc"}
          </p>
        </div>
      </section>

      {/* Alerts */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{feedback}</span>
        </div>
      )}

      {/* Inline Create Manual Cashflow Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#e0d9d0] bg-white p-4 shadow-xs dark:border-[#322e2a] dark:bg-[#191816]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
              {lang === "en" ? "New Manual Cashflow Entry" : "Ghi khoản thu / chi thủ công"}
            </h3>
            <div className="inline-flex rounded-lg border border-[#e0d9d0] bg-[#f5f2ee] p-0.5 dark:border-[#322e2a] dark:bg-[#23211e]">
              <button
                type="button"
                onClick={() => setEntryType("expense")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  entryType === "expense"
                    ? "bg-white text-rose-700 shadow-xs dark:bg-[#191816] dark:text-rose-400"
                    : "text-[#6f6861] dark:text-[#9c948b]"
                }`}
              >
                {lang === "en" ? "Expense (-)" : "Khoản Chi (-)"}
              </button>
              <button
                type="button"
                onClick={() => setEntryType("income")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  entryType === "income"
                    ? "bg-white text-emerald-700 shadow-xs dark:bg-[#191816] dark:text-emerald-400"
                    : "text-[#6f6861] dark:text-[#9c948b]"
                }`}
              >
                {lang === "en" ? "Income (+)" : "Khoản Thu (+)"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                {lang === "en" ? "Category" : "Danh mục"}
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-2 text-xs text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === "en" ? c.en : c.vi}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="flex items-center justify-between font-medium text-[#5c554e] dark:text-[#b5aea6]">
                <span>{lang === "en" ? "Amount (VND)" : "Số tiền (₫)"}</span>
                {parsedPreview > 0 && (
                  <span className="font-mono text-[11px] text-accent">
                    {formatVnd(parsedPreview)}
                  </span>
                )}
              </span>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="150000"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-2 font-mono text-xs text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                {lang === "en" ? "Date (optional)" : "Ngày phát sinh (tuỳ chọn)"}
              </span>
              <input
                type="date"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-2 text-xs text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#5c554e] dark:text-[#b5aea6]">
                {lang === "en" ? "Note" : "Diễn giải / Ghi chú"}
              </span>
              <input
                type="text"
                placeholder={lang === "en" ? "e.g., Bought zip bags" : "VD: Mua túi zip & tag mác"}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-lg border border-[#ddd6ce] bg-[#faf9f7] px-2.5 py-2 text-xs text-[#1f1d1b] outline-none focus:border-[#a89f96] dark:border-[#35312c] dark:bg-[#131210] dark:text-[#f5f2ee]"
              />
            </label>
          </div>

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="inline-flex h-8 items-center rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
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
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-9 items-center rounded-md border border-zinc-200 bg-zinc-100/80 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            {(["all", "income", "expense"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`inline-flex h-full items-center rounded-[5px] px-2.5 font-medium transition-colors ${
                  typeFilter === t
                    ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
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

          <select
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(
                e.target.value as "all" | "manual" | "sales_order" | "purchase_order"
              )
            }
            className="h-9 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">{lang === "en" ? "All sources" : "Tất cả nguồn"}</option>
            <option value="manual">{lang === "en" ? "Manual entries" : "Ghi thủ công"}</option>
            <option value="sales_order">{lang === "en" ? "Retail sales" : "Đơn bán lẻ"}</option>
            <option value="purchase_order">{lang === "en" ? "Import orders" : "Đơn nhập hàng"}</option>
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            strokeWidth={1.75}
          />
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === "en" ? "Search note, category (/)..." : "Tìm ghi chú, danh mục (/)..."}
            className="h-9 w-full rounded-md border border-zinc-200 bg-white pl-8 pr-3 text-xs text-zinc-950 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
          />
        </div>
      </div>

      {/* Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-[#e7e2dc] bg-white dark:border-[#2c2925] dark:bg-[#191816]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#ece7e1] bg-[#faf8f5] text-[11px] font-semibold text-[#6f6861] dark:border-[#2b2825] dark:bg-[#1d1b18] dark:text-[#9c948b]">
                <th className="px-4 py-2.5">{lang === "en" ? "Date" : "Ngày"}</th>
                <th className="px-3 py-2.5">{lang === "en" ? "Type" : "Loại"}</th>
                <th className="px-3 py-2.5">{lang === "en" ? "Category" : "Danh mục"}</th>
                <th className="px-3 py-2.5">{lang === "en" ? "Source" : "Nguồn"}</th>
                <th className="px-3 py-2.5">{lang === "en" ? "Note" : "Diễn giải"}</th>
                <th className="px-4 py-2.5 text-right">{lang === "en" ? "Amount" : "Số tiền"}</th>
                <th className="w-10 px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1ece6] dark:divide-[#262320]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#756d65] dark:text-[#9c948b]">
                    {lang === "en" ? "Loading ledger..." : "Đang tải sổ thu chi..."}
                  </td>
                </tr>
              ) : filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[#756d65] dark:text-[#9c948b]">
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
                      className="transition hover:bg-[#faf8f5] dark:hover:bg-[#1f1d1a]"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 text-[#5e5750] tabular-nums dark:text-[#b5aea6]">
                        {formatShortDate(row.occurred_at)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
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
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                        {categoryLabel(row.category, lang)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="rounded-md border border-[#e3ddd6] bg-[#f7f4f0] px-1.5 py-0.5 text-[10.5px] text-[#6b645c] dark:border-[#322e2a] dark:bg-[#23211e] dark:text-[#a8a097]">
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
                      <td className="max-w-xs truncate px-3 py-2.5 text-[#5c554e] dark:text-[#b5aea6]">
                        {row.note ?? "—"}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums ${
                          isIncome
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {isIncome ? "+" : "-"}
                        {formatVnd(row.amount_vnd)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {row.source === "manual" && (
                          <button
                            type="button"
                            onClick={() => handleDelete(row)}
                            title={lang === "en" ? "Delete manual entry" : "Xoá giao dịch thủ công"}
                            className="rounded-md p-1 text-[#8c847b] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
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
    </div>
  );
}
