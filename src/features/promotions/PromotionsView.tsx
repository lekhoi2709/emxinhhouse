import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Edit3, Plus, Trash2 } from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
  useTableSort,
} from "@/components/ui/TableControls";
import { useToast } from "@/components/ui/Toast";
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
import { getCached, setCached } from "@/lib/viewCache";

export function PromotionsView() {
  const { lang } = useI18n();
  const toast = useToast();
  const { sort, toggleSort } = useTableSort();
  const cachedPromos = getCached<Promotion[]>("promotions");
  const [promos, setPromos] = useState<Promotion[]>(cachedPromos ?? []);
  const [loading, setLoading] = useState(!cachedPromos);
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
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">("all");
  const [pendingDelete, setPendingDelete] = useState<Promotion | null>(null);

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
    if (!getCached("promotions")) {
      setLoading(true);
    }
    setError(null);
    try {
      const list = await listPromotions(false);
      setCached("promotions", list);
      setPromos(list);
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
      setFeedback(null);
      toast.success(lang === "en" ? "Promotion deleted." : "Đã xoá khuyến mãi.");
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  const visiblePromos = useMemo(() => {
    const base =
      statusFilter === "active"
        ? promos.filter((p) => p.active)
        : statusFilter === "paused"
          ? promos.filter((p) => !p.active)
          : promos;
    if (!sort) return base;
    const mul = sort.dir === "asc" ? 1 : -1;
    return [...base].sort((a, b) => {
      switch (sort.key) {
        case "name":
          return a.name.localeCompare(b.name) * mul;
        case "discount":
          return (a.discount_value - b.discount_value) * mul;
        case "minOrder":
          return (a.min_order_vnd - b.min_order_vnd) * mul;
        case "used":
          return (a.usage_count - b.usage_count) * mul;
        case "status":
          return (Number(a.active) - Number(b.active)) * mul;
        default:
          return 0;
      }
    });
  }, [promos, statusFilter, sort]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={lang === "en" ? "Promotions" : "Khuyến mãi"}
        subtitle={
          lang === "en"
            ? "Set up percentage or fixed discounts to apply directly in offline sales."
            : "Tạo ưu đãi giảm % hoặc giảm tiền mặt để chọn nhanh khi tạo đơn bán lẻ."
        }
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{lang === "en" ? "New promotion" : "Tạo khuyến mãi"}</span>
          </button>
        }
      />

      {error && <AlertBanner tone="error">{error}</AlertBanner>}
      {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        size="lg"
        title={
          editingId
            ? lang === "en"
              ? "Edit promotion"
              : "Sửa khuyến mãi"
            : lang === "en"
              ? "New promotion"
              : "Tạo chương trình khuyến mãi"
        }
      >
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Name *" : "Tên chương trình *"}
              </span>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === "en" ? "e.g., VIP 10% Off" : "VD: Giảm 10% khách quen"}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Code (optional)" : "Mã ưu đãi (tuỳ chọn)"}
              </span>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VIP10"
                className="font-mono uppercase"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Discount type" : "Kiểu giảm"}
              </span>
              <Select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as PromotionDiscountType)}
              >
                <option value="percent">{lang === "en" ? "Percentage (%)" : "Theo phần trăm (%)"}</option>
                <option value="fixed_vnd">{lang === "en" ? "Fixed amount (₫)" : "Trừ tiền trực tiếp (₫)"}</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {discountType === "percent"
                  ? lang === "en"
                    ? "Percent (%)"
                    : "Mức giảm (%)"
                  : lang === "en"
                    ? "Amount (₫)"
                    : "Số tiền giảm (₫)"}
              </span>
              <Input
                required
                inputMode="numeric"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder={discountType === "percent" ? "10" : "50000"}
                className="font-mono"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Min order (₫)" : "Đơn tối thiểu (₫)"}
              </span>
              <Input
                inputMode="numeric"
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value)}
                placeholder="0"
                className="font-mono"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-subtle">
                {lang === "en" ? "Note" : "Ghi chú"}
              </span>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2 border-t border-border/80 pt-4">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Cancel" : "Huỷ"}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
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
      </Modal>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5">
          {(
            [
              { id: "all", vi: "Tất cả", en: "All" },
              { id: "active", vi: "Đang bật", en: "Active" },
              { id: "paused", vi: "Tạm tắt", en: "Paused" },
            ] as const
          ).map((f) => {
            const active = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`inline-flex h-full items-center rounded-lg px-3 text-xs font-medium transition-all ${
                  active
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {lang === "en" ? f.en : f.vi}
              </button>
            );
          })}
        </div>

        <TableLayoutPicker layout={promoLayout} />
      </div>

      <div className="atelier-sheet overflow-x-auto rounded-2xl border border-border/90 bg-surface">
        <table
          style={{ width: `${promoLayout.totalWidth + 80}px`, minWidth: "100%" }}
          className="atelier-table table-fixed"
        >
          <TableColGroup layout={promoLayout} trailingActionWidth={80} />
          <thead>
            <tr className="border-b border-border bg-surface text-xs font-medium text-muted">
              {promoLayout.visibleColumns.map((col) => (
                <ResizableTh
                  key={col.key}
                  column={col}
                  layout={promoLayout}
                  draggingKey={dragCol}
                  onDragKeyChange={setDragCol}
                  sortable={col.key !== "code"}
                  sort={sort}
                  onSort={toggleSort}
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
            ) : visiblePromos.length === 0 ? (
              <tr>
                <td colSpan={promoLayout.visibleColumns.length + 1} className="px-4 py-8 text-center text-muted">
                  {lang === "en"
                    ? "No promotions yet. Create one to apply during sales."
                    : "Chưa có chương trình khuyến mãi nào."}
                </td>
              </tr>
            ) : (
              visiblePromos.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => openEdit(p)}
                  className="cursor-pointer transition-colors hover:bg-surface-hover"
                >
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
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggle(p);
                              }}
                              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                                p.active
                                  ? "border-border bg-surface text-emerald-800 hover:bg-surface-hover dark:text-emerald-300"
                                  : "border-border/80 bg-surface-subtle/70 text-muted hover:bg-surface-hover"
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-full ${
                                  p.active ? "bg-emerald-500" : "bg-muted/55"
                                }`}
                              />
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
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(p);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
                        title={lang === "en" ? "Edit" : "Sửa"}
                      >
                        <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingDelete(p);
                        }}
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

      <ConfirmDialog
        open={pendingDelete != null}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          await handleDelete(id);
        }}
        title={lang === "en" ? "Delete promotion?" : "Xoá khuyến mãi?"}
        description={
          lang === "en"
            ? `Delete "${pendingDelete?.name}"? You can also pause it instead of deleting.`
            : `Xoá chương trình "${pendingDelete?.name}"? Bạn cũng có thể bấm trạng thái để Tạm tắt thay vì xoá.`
        }
        confirmLabel={lang === "en" ? "Delete promotion" : "Xoá khuyến mãi"}
      />
    </div>
  );
}
