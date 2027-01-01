import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Edit3, Plus, Search, Trash2 } from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsStrip } from "@/components/ui/StatsStrip";
import {
  ResizableTh,
  TableColGroup,
  TableLayoutPicker,
  useTableSort,
} from "@/components/ui/TableControls";
import { useToast } from "@/components/ui/Toast";
import {
  createCustomer,
  CustomerSummary,
  deleteCustomer,
  listCustomers,
  updateCustomer,
} from "@/features/customers/api";
import { extractErrorMessage, formatShortDate, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { TableColumnSpec, useTableLayout } from "@/lib/tableLayout";
import { getCached, setCached } from "@/lib/viewCache";

export function CustomersView() {
  const { lang } = useI18n();
  const toast = useToast();
  const { sort, toggleSort } = useTableSort();
  const cachedCusts = getCached<CustomerSummary[]>("customers");
  const [customers, setCustomers] = useState<CustomerSummary[]>(cachedCusts ?? []);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(!cachedCusts);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [social, setSocial] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CustomerSummary | null>(null);

  const custColumnSpecs = useMemo<TableColumnSpec[]>(
    () => [
      { key: "name", label: lang === "en" ? "Customer" : "Khách hàng", defaultWidth: 220, minWidth: 140, locked: true },
      { key: "phone", label: lang === "en" ? "Phone" : "Điện thoại", defaultWidth: 125, minWidth: 95 },
      { key: "social", label: "IG / FB / Zalo", defaultWidth: 140, minWidth: 100 },
      { key: "orders", label: lang === "en" ? "Orders" : "Số đơn", defaultWidth: 86, minWidth: 70, align: "right" },
      { key: "spent", label: lang === "en" ? "Total spent" : "Tổng mua", defaultWidth: 140, minWidth: 105, align: "right" },
      { key: "lastOrder", label: lang === "en" ? "Last order" : "Lần mua cuối", defaultWidth: 120, minWidth: 95 },
    ],
    [lang]
  );
  const custLayout = useTableLayout("customers_table", custColumnSpecs);

  const load = useCallback(async () => {
    if (!search && !getCached("customers")) {
      setLoading(true);
    }
    setError(null);
    try {
      const list = await listCustomers(search);
      if (!search) {
        setCached("customers", list);
      }
      setCustomers(list);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, search ? 140 : 0);
    return () => window.clearTimeout(timer);
  }, [load, search]);

  useEffect(() => {
    function onNew() {
      openCreate();
    }
    function onSearch() {
      searchRef.current?.focus();
    }
    window.addEventListener("emxinh:new", onNew);
    window.addEventListener("emxinh:search", onSearch);
    return () => {
      window.removeEventListener("emxinh:new", onNew);
      window.removeEventListener("emxinh:search", onSearch);
    };
  }, []);

  function openCreate() {
    setEditingId(null);
    setName("");
    setPhone("");
    setSocial("");
    setAddress("");
    setNote("");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEdit(c: CustomerSummary) {
    setEditingId(c.id);
    setName(c.name);
    setPhone(c.phone ?? "");
    setSocial(c.social_handle ?? "");
    setAddress(c.address ?? "");
    setNote(c.note ?? "");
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
    const payload = {
      name: name.trim(),
      phone: phone.trim() || null,
      social_handle: social.trim() || null,
      address: address.trim() || null,
      note: note.trim() || null,
    };
    try {
      if (editingId) {
        await updateCustomer(editingId, payload);
        setFeedback(lang === "en" ? "Customer updated." : "Đã cập nhật khách hàng.");
      } else {
        await createCustomer(payload);
        setFeedback(lang === "en" ? "Customer added." : "Đã thêm khách hàng mới.");
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    setFeedback(null);
    try {
      await deleteCustomer(id);
      setFeedback(null);
      toast.success(lang === "en" ? "Customer deleted." : "Đã xoá khách hàng.");
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  const totalSpent = customers.reduce((sum, c) => sum + c.total_spent_vnd, 0);
  const totalOrders = customers.reduce((sum, c) => sum + c.order_count, 0);

  const sortedCustomers = useMemo(() => {
    if (!sort) return customers;
    const mul = sort.dir === "asc" ? 1 : -1;
    return [...customers].sort((a, b) => {
      switch (sort.key) {
        case "name":
          return a.name.localeCompare(b.name) * mul;
        case "orders":
          return (a.order_count - b.order_count) * mul;
        case "spent":
          return (a.total_spent_vnd - b.total_spent_vnd) * mul;
        case "lastOrder":
          return (a.last_order_at ?? "").localeCompare(b.last_order_at ?? "") * mul;
        default:
          return 0;
      }
    });
  }, [customers, sort]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={lang === "en" ? "Customers" : "Khách hàng"}
        subtitle={
          lang === "en"
            ? "Save repeat buyers, contact info, and track purchase history."
            : "Lưu thông tin khách quen, lịch sử mua hàng và tổng chi tiêu."
        }
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{lang === "en" ? "Add customer" : "Thêm khách hàng"}</span>
          </button>
        }
      />

      <StatsStrip
        columns={3}
        items={[
          {
            label: lang === "en" ? "Saved customers" : "Khách đã lưu",
            value: customers.length,
          },
          {
            label: lang === "en" ? "Linked orders" : "Đơn đã gắn khách",
            value: totalOrders,
          },
          {
            label: lang === "en" ? "Total spent" : "Tổng chi tiêu",
            value: formatVnd(totalSpent),
          },
        ]}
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
              ? "Edit customer"
              : "Sửa thông tin khách hàng"
            : lang === "en"
              ? "New customer"
              : "Thêm khách hàng mới"
        }
      >
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-muted">
                {lang === "en" ? "Name *" : "Tên khách *"}
              </span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === "en" ? "e.g., Linh Nguyen" : "VD: Chị Linh"}
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-muted">
                {lang === "en" ? "Phone" : "Số điện thoại"}
              </span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xx..."
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs tabular-nums text-foreground outline-none focus:border-accent"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-muted">
                IG / Facebook / Zalo
              </span>
              <input
                value={social}
                onChange={(e) => setSocial(e.target.value)}
                placeholder="@handle"
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="h-4 font-medium text-muted">
                {lang === "en" ? "Note (size, style)" : "Ghi chú (size, gu đồ)"}
              </span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={lang === "en" ? "Usually wears S" : "Thường mặc size S"}
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs sm:col-span-2">
              <span className="h-4 font-medium text-muted">
                {lang === "en" ? "Address" : "Địa chỉ"}
              </span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent"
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
                  ? "Save customer"
                  : "Lưu khách hàng"}
            </button>
          </div>
        </form>
      </Modal>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            strokeWidth={1.75}
          />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === "en" ? "Search name, phone, handle (/)..." : "Tìm tên, SĐT, IG/Zalo (/)..."}
            className="h-9 w-full rounded-md border border-border-strong bg-surface pl-8 pr-3 text-xs text-foreground outline-none focus:border-accent"
          />
        </div>
        <TableLayoutPicker layout={custLayout} uiSize="default" />
      </div>

      <div className="max-h-[calc(100vh-310px)] overflow-auto rounded-xl border border-border bg-surface">
        <table
          style={{ width: `${custLayout.totalWidth + 80}px`, minWidth: "100%" }}
          className="table-fixed border-collapse text-left text-[13px]"
        >
          <TableColGroup layout={custLayout} trailingActionWidth={80} />
          <thead className="sticky top-0 z-10 bg-surface-subtle">
            <tr className="border-b border-border text-xs font-medium text-muted">
              {custLayout.visibleColumns.map((col) => (
                <ResizableTh
                  key={col.key}
                  column={col}
                  layout={custLayout}
                  draggingKey={dragCol}
                  onDragKeyChange={setDragCol}
                  sortable={["name", "orders", "spent", "lastOrder"].includes(col.key)}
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
                <td colSpan={custLayout.visibleColumns.length + 1} className="px-4 py-8 text-center text-muted">
                  {lang === "en" ? "Loading customers..." : "Đang tải danh sách khách hàng..."}
                </td>
              </tr>
            ) : sortedCustomers.length === 0 ? (
              <tr>
                <td colSpan={custLayout.visibleColumns.length + 1} className="px-4 py-8 text-center text-muted">
                  {lang === "en"
                    ? "No customers saved yet."
                    : "Chưa có khách hàng nào được lưu."}
                </td>
              </tr>
            ) : (
              sortedCustomers.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => openEdit(c)}
                  className="cursor-pointer transition-colors hover:bg-surface-hover"
                >
                  {custLayout.visibleColumns.map((col) => {
                    switch (col.key) {
                      case "name":
                        return (
                          <td key={col.key} className="overflow-hidden px-3.5 py-2.5">
                            <p className="truncate font-medium text-foreground">{c.name}</p>
                            {c.note && (
                              <p title={c.note} className="mt-0.5 truncate text-[11px] text-muted">
                                {c.note}
                              </p>
                            )}
                          </td>
                        );
                      case "phone":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 tabular-nums text-subtle">
                            {c.phone || "—"}
                          </td>
                        );
                      case "social":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-subtle">
                            {c.social_handle || "—"}
                          </td>
                        );
                      case "orders":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                            {c.order_count}
                          </td>
                        );
                      case "spent":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 text-right font-medium tabular-nums text-foreground">
                            {formatVnd(c.total_spent_vnd)}
                          </td>
                        );
                      case "lastOrder":
                        return (
                          <td key={col.key} className="truncate whitespace-nowrap px-3.5 py-2.5 tabular-nums text-muted">
                            {formatShortDate(c.last_order_at)}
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
                          openEdit(c);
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
                          setPendingDelete(c);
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
        title={lang === "en" ? "Delete customer?" : "Xoá khách hàng?"}
        description={
          lang === "en"
            ? `Remove "${pendingDelete?.name}" from your saved customer list? Past sales orders remain intact.`
            : `Xoá "${pendingDelete?.name}" khỏi danh sách khách quen? Lịch sử các phiếu bán cũ vẫn được giữ nguyên.`
        }
        confirmLabel={lang === "en" ? "Delete customer" : "Xoá khách"}
      />
    </div>
  );
}
