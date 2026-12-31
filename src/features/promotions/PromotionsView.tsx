import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Select } from "@/components/ui/Select";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
} from "@/components/ui/TableControls";
import {
  createPromotion,
  deletePromotion,
  listPromotions,
  Promotion,
  PromotionDiscountType,
  togglePromotion,
  updatePromotion,
} from "@/features/promotions/api";
import { extractErrorMessage, formatVnd, parseVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";

export function PromotionsView() {
  const { lang } = useI18n();
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<PromotionDiscountType>("percent");
  const [discountValue, setDiscountValue] = useState("10");
  const [minOrder, setMinOrder] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [dragCol, setDragCol] = useState<string | null>(null);

  const promoColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "name", label: lang === "en" ? "Promotion" : "Chương trình", defaultWidth: 230, minWidth: 140, locked: true },
      { key: "code", label: lang === "en" ? "Code" : "Mã", defaultWidth: 110, minWidth: 80 },
      { key: "discount", label: lang === "en" ? "Discount" : "Mức giảm", defaultWidth: 120, minWidth: 90, align: "right" },
      { key: "minOrder", label: lang === "en" ? "Min order" : "Đơn tối thiểu", defaultWidth: 135, minWidth: 100, align: "right" },
      { key: "used", label: lang === "en" ? "Used" : "Đã dùng", defaultWidth: 90, minWidth: 72, align: "right" },
      { key: "status", label: lang === "en" ? "Status" : "Trạng thái", defaultWidth: 115, minWidth: 90 },
    ],
    [lang]
  );
  const promoLayout = useTableLayout("promotions_table", promoColumnSpecs);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPromos(await listPromotions(false));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    function onNew() {
      openCreate();
    }
    window.addEventListener("emxinh:new", onNew);
    return () => window.removeEventListener("emxinh:new", onNew);
  }, []);

  function openCreate() {
    setEditingId(null);
    setName("");
    setCode("");
    setDiscountType("percent");
    setDiscountValue("10");
    setMinOrder("");
    setNote("");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEdit(p: Promotion) {
    setEditingId(p.id);
    setName(p.name);
    setCode(p.code ?? "");
    setDiscountType(p.discount_type);
    setDiscountValue(String(p.discount_value));
    setMinOrder(p.min_order_vnd > 0 ? String(p.min_order_vnd) : "");
    setNote(p.note ?? "");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    const val =
      discountType === "percent"
        ? Number.parseInt(discountValue, 10) || 0
        : parseVnd(discountValue);
    const payload = {
      name: name.trim(),
      code: code.trim().toUpperCase() || null,
      discount_type: discountType,
      discount_value: val,
      min_order_vnd: parseVnd(minOrder),
      active: true,
      note: note.trim() || null,
    };
    try {
      if (editingId) {
        await updatePromotion(editingId, payload);
        setFeedback(lang === "en" ? "Promotion updated." : "Đã cập nhật khuyến mãi.");
      } else {
        await createPromotion(payload);
        setFeedback(lang === "en" ? "Promotion created." : "Đã tạo chương trình khuyến mãi.");
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(p: Promotion) {
    setError(null);
    try {
      await togglePromotion(p.id, !p.active);
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    setFeedback(null);
    try {
      await deletePromotion(id);
      setFeedback(lang === "en" ? "Promotion deleted." : "Đã xoá khuyến mãi.");
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {lang === "en" ? "Promotions" : "Khuyến mãi"}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {lang === "en"
              ? "Set up percentage or fixed discounts to apply directly in offline sales."
              : "Tạo ưu đãi giảm % hoặc giảm tiền mặt để chọn nhanh khi tạo đơn bán lẻ."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TableLayoutPicker layout={promoLayout} />
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openCreate())}
            className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors"
          >
            {showForm ? (
              <>
                <X className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{lang === "en" ? "Close" : "Đóng"}</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{lang === "en" ? "New promotion" : "Tạo khuyến mãi"}</span>
              </>
            )}
          </button>
        </div>
      </header>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{feedback}</span>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-border bg-surface p-4"
        >
          <h3 className="mb-3 text-sm font-semibold text-foreground">
            {editingId
              ? lang === "en"
                ? "Edit promotion"
                : "Sửa khuyến mãi"
              : lang === "en"
                ? "New promotion"
                : "Tạo chương trình khuyến mãi"}
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted">
                {lang === "en" ? "Name *" : "Tên chương trình *"}
              </span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === "en" ? "e.g., VIP 10% Off" : "VD: Giảm 10% khách quen"}
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted">
                {lang === "en" ? "Code (optional)" : "Mã ưu đãi (tuỳ chọn)"}
              </span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VIP10"
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 font-mono text-xs uppercase text-foreground outline-none focus:border-accent"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted">
                {lang === "en" ? "Discount type" : "Kiểu giảm"}
              </span>
              <Select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as PromotionDiscountType)}
              >
                <option value="percent">{lang === "en" ? "Percentage (%)" : "Theo phần trăm (%)"}</option>
                <option value="fixed_vnd">{lang === "en" ? "Fixed amount (₫)" : "Trừ tiền trực tiếp (₫)"}</option>
              </Select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted">
                {discountType === "percent"
                  ? lang === "en"
                    ? "Percent (%)"
                    : "Mức giảm (%)"
                  : lang === "en"
                    ? "Amount (₫)"
                    : "Số tiền giảm (₫)"}
              </span>
              <input
                required
                inputMode="numeric"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder={discountType === "percent" ? "10" : "50000"}
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-accent"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted">
                {lang === "en" ? "Min order (₫)" : "Đơn tối thiểu (₫)"}
              </span>
              <input
                inputMode="numeric"
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value)}
                placeholder="0"
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-accent"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted">
                {lang === "en" ? "Note" : "Ghi chú"}
              </span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
              />
            </label>
          </div>

          <div className="mt-3 flex justify-end gap-2">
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
                  ? "Save promotion"
                  : "Lưu khuyến mãi"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table
          style={{ width: `${promoLayout.totalWidth + 80}px`, minWidth: "100%" }}
          className="table-fixed border-collapse text-left text-xs"
        >
          <TableColGroup layout={promoLayout} trailingActionWidth={80} />
          <thead>
            <tr className="border-b border-border bg-surface-subtle/60 text-[11px] font-medium text-muted">
              {promoLayout.visibleColumns.map((col) => (
                <ResizableTh
                  key={col.key}
                  column={col}
                  layout={promoLayout}
                  draggingKey={dragCol}
                  onDragKeyChange={setDragCol}
                  className="px-3.5 py-2.5"
                />
              ))}
              <th className="w-20 px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={promoLayout.visibleColumns.length + 1} className="px-4 py-8 text-center text-muted">
                  {lang === "en" ? "Loading promotions..." : "Đang tải khuyến mãi..."}
                </td>
              </tr>
            ) : promos.length === 0 ? (
              <tr>
                <td colSpan={promoLayout.visibleColumns.length + 1} className="px-4 py-8 text-center text-muted">
                  {lang === "en"
                    ? "No promotions yet. Create one to apply during sales."
                    : "Chưa có chương trình khuyến mãi nào."}
                </td>
              </tr>
            ) : (
              promos.map((p) => (
                <tr key={p.id} className="hover:bg-surface-hover">
                  {promoLayout.visibleColumns.map((col) => {
                    switch (col.key) {
                      case "name":
                        return (
                          <td key={col.key} className="overflow-hidden px-3.5 py-2.5">
                            <p className="truncate font-medium text-foreground">{p.name}</p>
                            {p.note && (
                              <p title={p.note} className="mt-0.5 truncate text-[11px] text-muted">
                                {p.note}
                              </p>
                            )}
                          </td>
                        );
                      case "code":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 font-mono text-subtle">
                            {p.code || "—"}
                          </td>
                        );
                      case "discount":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums text-accent">
                            {p.discount_type === "percent"
                              ? `-${p.discount_value}%`
                              : `-${formatVnd(p.discount_value)}`}
                          </td>
                        );
                      case "minOrder":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-subtle">
                            {p.min_order_vnd > 0 ? formatVnd(p.min_order_vnd) : "—"}
                          </td>
                        );
                      case "used":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                            {p.usage_count}
                          </td>
                        );
                      case "status":
                        return (
                          <td key={col.key} className="whitespace-nowrap px-3.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => void handleToggle(p)}
                              className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                                p.active
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                                  : "border-border bg-surface-subtle text-muted"
                              }`}
                            >
                              {p.active
                                ? lang === "en"
                                  ? "Active"
                                  : "Đang bật"
                                : lang === "en"
                                  ? "Paused"
                                  : "Tạm tắt"}
                            </button>
                          </td>
                        );
                      default:
                        return null;
                    }
                  })}
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
                        title={lang === "en" ? "Edit" : "Sửa"}
                      >
                        <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(p.id)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        title={lang === "en" ? "Delete" : "Xoá"}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
