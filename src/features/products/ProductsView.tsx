import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { EmptyState, TableSkeleton } from "@/components/ui/TableSkeleton";
import { useToast } from "@/components/ui/Toast";
import {
  getCachedRelativeImageDataUrl,
  readRelativeImageDataUrl,
} from "@/features/attachments/api";
import { useI18n } from "@/lib/i18n";
import { extractErrorMessage, formatVnd, parseVnd } from "@/lib/format";
import { getCached, setCached } from "@/lib/viewCache";
import {
  ProductVariant,
  ProductWithVariants,
  createProduct,
  createVariant,
  deleteVariant,
  listProducts,
  updateVariant,
} from "./api";

type ProductViewMode = "grid" | "list";
const VIEW_MODE_KEY = "emxinhhouse-products-view-mode";

function loadViewMode(): ProductViewMode {
  if (typeof window === "undefined") return "grid";
  return window.localStorage.getItem(VIEW_MODE_KEY) === "list" ? "list" : "grid";
}

function colorToDotHex(name: string): string {
  const n = name.trim().toLowerCase();
  if (!n) return "#d6c8cd";
  if (n.includes("trắng") || n.includes("white")) return "#f8f5f2";
  if (n.includes("đen") || n.includes("black")) return "#231f20";
  if (n.includes("hồng") || n.includes("pink") || n.includes("rose")) return "#d98ca0";
  if (n.includes("đỏ") || n.includes("red") || n.includes("rượu") || n.includes("wine")) return "#9f3644";
  if (n.includes("vàng") || n.includes("yellow") || n.includes("bơ")) return "#e2c16b";
  if (n.includes("navy") || n.includes("than")) return "#2c3a56";
  if (n.includes("xanh dương") || n.includes("xanh da trời") || n.includes("blue") || n.includes("sky")) return "#7fa6cc";
  if (n.includes("xanh") || n.includes("green") || n.includes("rêu") || n.includes("sage") || n.includes("matcha")) return "#6f967c";
  if (n.includes("xám") || n.includes("ghi") || n.includes("gray") || n.includes("grey")) return "#9a9496";
  if (n.includes("nâu") || n.includes("brown") || n.includes("cafe") || n.includes("chocolate")) return "#7c5a46";
  if (n.includes("kem") || n.includes("be") || n.includes("cream") || n.includes("beige") || n.includes("ivory")) return "#e8dccb";
  if (n.includes("tím") || n.includes("purple") || n.includes("lilac")) return "#a992c2";
  if (n.includes("cam") || n.includes("orange") || n.includes("đào")) return "#d98a66";
  return "#c4adb2";
}

function summarizeVariants(item: ProductWithVariants) {
  const totalStock = item.variants.reduce((sum, v) => sum + v.stock_qty, 0);
  const costs = item.variants
    .map((v) => v.last_unit_cost_vnd)
    .filter((n): n is number => n != null && n > 0);
  const prices = item.variants
    .map((v) => v.default_sale_price_vnd)
    .filter((n): n is number => n != null && n > 0);
  const minCost = costs.length > 0 ? Math.min(...costs) : null;
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  const colors = Array.from(
    new Set(item.variants.map((v) => v.color.trim()).filter(Boolean))
  );
  const sizes = Array.from(
    new Set(item.variants.map((v) => v.size.trim()).filter(Boolean))
  );
  const marginPct =
    minCost != null && minPrice != null && minPrice > 0
      ? Math.round(((minPrice - minCost) / minPrice) * 100)
      : null;
  return { totalStock, minCost, minPrice, colors, sizes, marginPct };
}

export function ProductsView() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const cachedProducts = getCached<ProductWithVariants[]>("products");

  const [items, setItems] = useState<ProductWithVariants[]>(cachedProducts ?? []);
  const [covers, setCovers] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const x of cachedProducts ?? []) {
      if (x.product.cover_image_path) {
        const hit = getCachedRelativeImageDataUrl(x.product.cover_image_path);
        if (hit) map[x.product.id] = hit;
      }
    }
    return map;
  });
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ProductViewMode>(loadViewMode);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [loading, setLoading] = useState(!cachedProducts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Product Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");

  // Product Detail Modal (Variants & Photos)
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<"variants" | "photos">("variants");
  const [vColor, setVColor] = useState("");
  const [vSize, setVSize] = useState("Freesize");
  const [vSalePrice, setVSalePrice] = useState("");
  const [editingVariantPriceId, setEditingVariantPriceId] = useState<number | null>(null);
  const [editingVariantPriceInput, setEditingVariantPriceInput] = useState("");
  const [pendingDeleteVariant, setPendingDeleteVariant] = useState<ProductVariant | null>(null);

  async function refresh() {
    if (!getCached("products")) {
      setLoading(true);
    }
    setError(null);
    try {
      const list = await listProducts("");
      setCached("products", list);
      setItems(list);
      setLoading(false);

      // Hydrate cover images progressively from memory cache without blocking page paint
      const immediateCovers: Record<number, string> = {};
      const missing: ProductWithVariants[] = [];
      for (const x of list) {
        const path = x.product.cover_image_path;
        if (!path) continue;
        const hit = getCachedRelativeImageDataUrl(path);
        if (hit) immediateCovers[x.product.id] = hit;
        else missing.push(x);
      }
      if (Object.keys(immediateCovers).length > 0) {
        setCovers((prev) => ({ ...prev, ...immediateCovers }));
      }
      if (missing.length > 0) {
        const loaded = await Promise.all(
          missing.map(async (x) => {
            try {
              const url = await readRelativeImageDataUrl(x.product.cover_image_path!);
              return [x.product.id, url] as const;
            } catch {
              return null;
            }
          })
        );
        const fetchedCovers: Record<number, string> = {};
        for (const entry of loaded) {
          if (entry) fetchedCovers[entry[0]] = entry[1];
        }
        if (Object.keys(fetchedCovers).length > 0) {
          setCovers((prev) => ({ ...prev, ...fetchedCovers }));
        }
      }
    } catch (err) {
      setError(extractErrorMessage(err));
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const onSearch = () => searchRef.current?.focus();
    const onNew = () => setCreateOpen(true);
    window.addEventListener("emxinh:search", onSearch);
    window.addEventListener("emxinh:new", onNew);
    return () => {
      window.removeEventListener("emxinh:search", onSearch);
      window.removeEventListener("emxinh:new", onNew);
    };
  }, []);

  function switchViewMode(next: ProductViewMode) {
    setViewMode(next);
    window.localStorage.setItem(VIEW_MODE_KEY, next);
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const x of items) {
      const cat = x.product.category?.trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(({ product, variants }) => {
      if (categoryFilter !== "all" && (product.category?.trim() ?? "") !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      if (product.name.toLowerCase().includes(q)) return true;
      if ((product.category ?? "").toLowerCase().includes(q)) return true;
      return variants.some(
        (v) =>
          v.color.toLowerCase().includes(q) || v.size.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, pageSize]);

  const pageItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const selectedItem = useMemo(
    () => items.find((x) => x.product.id === selectedProductId) ?? null,
    [items, selectedProductId]
  );

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      setError(t.products.newNameErr);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createProduct({
        name: newName.trim(),
        category: newCategory.trim() || null,
      });
      setNewName("");
      setNewCategory("");
      setCreateOpen(false);
      toast.success(
        lang === "en" ? `Added "${created.name}".` : `Đã thêm mẫu "${created.name}".`
      );
      await refresh();
      setSelectedProductId(created.id);
      setDetailTab("variants");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddVariant(e: React.FormEvent, productId: number) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createVariant({
        product_id: productId,
        color: vColor.trim() || "",
        size: vSize.trim() || "Freesize",
        default_sale_price_vnd: vSalePrice.trim() ? parseVnd(vSalePrice) : null,
      });
      setVColor("");
      setVSize("Freesize");
      setVSalePrice("");
      toast.success(lang === "en" ? "Variant added." : "Đã thêm biến thể mới.");
      await refresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveVariantPrice(variant: ProductVariant) {
    const trimmed = editingVariantPriceInput.trim();
    const nextPrice = trimmed ? parseVnd(trimmed) : null;
    setEditingVariantPriceId(null);
    if (nextPrice === variant.default_sale_price_vnd) return;
    setBusy(true);
    setError(null);
    try {
      await updateVariant(variant.id, { default_sale_price_vnd: nextPrice });
      toast.success(
        lang === "en" ? "Updated default sale price." : "Đã cập nhật giá bán mặc định."
      );
      await refresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteVariant(variantId: number) {
    setBusy(true);
    setError(null);
    try {
      await deleteVariant(variantId);
      setPendingDeleteVariant(null);
      toast.success(lang === "en" ? "Variant deleted." : "Đã xoá biến thể SKU.");
      await refresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const totalVariants = items.reduce((sum, x) => sum + x.variants.length, 0);
  const startIndex = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIndex = Math.min(filtered.length, safePage * pageSize);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t.products.title}
        subtitle={
          <span className="tabular-nums">
            {t.products.summary(items.length, totalVariants)}
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{t.products.addProduct}</span>
          </button>
        }
      />

      {/* Single clean toolbar: Search + View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            strokeWidth={1.75}
          />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder={
              lang === "en"
                ? "Search style, category, color, size (/)..."
                : "Tìm tên mẫu, phân loại, màu, size (/)..."
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="inline-flex h-9 items-center rounded-xl border border-border/90 bg-surface-subtle/90 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => switchViewMode("grid")}
            className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 font-medium transition-all ${
              viewMode === "grid"
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                : "text-muted hover:text-foreground"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{lang === "en" ? "Cards" : "Thẻ"}</span>
          </button>
          <button
            type="button"
            onClick={() => switchViewMode("list")}
            className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3 font-medium transition-all ${
              viewMode === "list"
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/70"
                : "text-muted hover:text-foreground"
            }`}
          >
            <List className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{lang === "en" ? "List" : "Danh sách"}</span>
          </button>
        </div>
      </div>

      {/* Category chips row (shown when categories exist) */}
      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`inline-flex h-8 items-center rounded-full border px-3.5 text-xs font-medium transition-colors ${
              categoryFilter === "all"
                ? "border-accent-soft bg-accent-soft text-accent"
                : "border-border/90 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            {lang === "en" ? "All styles" : "Tất cả"}
          </button>
          {categories.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`inline-flex h-8 items-center rounded-full border px-3.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-accent-soft bg-accent-soft text-accent"
                    : "border-border/90 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Content */}
      {loading ? (
        <TableSkeleton rows={5} columns={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Tag className="h-5 w-5" strokeWidth={1.6} />}
          title={t.products.empty}
          description={
            lang === "en"
              ? "Add your first style or import an Excel sheet to populate products automatically."
              : "Tạo mẫu sản phẩm đầu tiên hoặc import từ Excel để hệ thống tự sinh danh mục & SKU."
          }
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.products.addProduct}</span>
            </button>
          }
        />
      ) : viewMode === "grid" ? (
        /* PARISIAN LOOKBOOK CARD GRID */
        <div className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {pageItems.map((entry) => {
            const { product, variants } = entry;
            const coverUrl = covers[product.id];
            const stats = summarizeVariants(entry);
            const marginTone =
              stats.marginPct == null
                ? "text-muted"
                : stats.marginPct >= 45
                  ? "text-emerald-700 dark:text-emerald-400"
                  : stats.marginPct >= 30
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-rose-600 dark:text-rose-400";
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => {
                  setSelectedProductId(product.id);
                  setDetailTab("variants");
                }}
                className="group flex flex-col text-left focus:outline-none"
              >
                {/* Floating 4:5 fashion lookbook frame (zero boxy card chrome) */}
                <div className="atelier-sheet relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-border/80 bg-surface-subtle transition-all duration-300 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-accent/40">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt={product.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted/45">
                      <Tag className="h-7 w-7" strokeWidth={1.25} />
                      <span className="font-display text-xs italic tracking-wide">
                        {lang === "en" ? "No lookbook photo" : "Chưa có ảnh mẫu"}
                      </span>
                    </div>
                  )}
                  <span
                    className={`absolute right-3 top-3 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums shadow-xs ${
                      stats.totalStock > 0
                        ? "border-border/80 bg-surface/95 text-foreground"
                        : "border-border/70 bg-surface-subtle/95 text-muted"
                    }`}
                  >
                    {lang === "en" ? `${stats.totalStock} left` : `Tồn ${stats.totalStock}`}
                  </span>
                </div>

                {/* Editorial caption below image */}
                <div className="flex flex-1 flex-col justify-between gap-2 px-0.5 pt-3">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display line-clamp-1 text-[15px] font-medium leading-snug text-foreground transition-colors group-hover:text-accent">
                        {product.name}
                      </h3>
                      <span className="shrink-0 text-[13.5px] font-semibold tabular-nums text-foreground">
                        {stats.minPrice != null ? formatVnd(stats.minPrice) : "—"}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                      <span className="truncate">
                        {product.category || (lang === "en" ? "Uncategorized" : "Chưa phân loại")} ·{" "}
                        <span className="tabular-nums">
                          {variants.length} {lang === "en" ? "SKUs" : "SKU"}
                        </span>
                      </span>
                      {stats.colors.length > 0 && (
                        <span
                          className="flex shrink-0 items-center gap-1"
                          title={stats.colors.join(", ")}
                        >
                          {stats.colors.slice(0, 4).map((color) => (
                            <span
                              key={color}
                              style={{ backgroundColor: colorToDotHex(color) }}
                              className="h-2.5 w-2.5 rounded-full border border-border-strong/70"
                            />
                          ))}
                          {stats.colors.length > 4 && (
                            <span className="text-[10px] tabular-nums text-muted">
                              +{stats.colors.length - 4}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/65 pt-2 text-[11.5px] tabular-nums">
                    <div className="flex min-w-0 items-center gap-1 truncate text-muted">
                      {stats.sizes.length > 0 ? (
                        <span className="truncate">
                          {stats.sizes.slice(0, 4).join(" · ")}
                          {stats.sizes.length > 4 ? ` +${stats.sizes.length - 4}` : ""}
                        </span>
                      ) : (
                        <span>
                          {lang === "en" ? "Cost" : "Vốn"} {formatVnd(stats.minCost)}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 text-muted">
                      <span>{formatVnd(stats.minCost)}</span>
                      {stats.marginPct != null && (
                        <span className={`font-semibold ${marginTone}`}>
                          · {stats.marginPct}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        /* STUDIO LEDGER LIST VIEW */
        <div className="atelier-sheet overflow-x-auto rounded-2xl border border-border/90 bg-surface">
          <table className="atelier-table min-w-[680px]">
            <thead>
              <tr className="border-b border-border bg-surface text-xs font-medium text-muted">
                <th className="px-4 py-3">{lang === "en" ? "Product" : "Mẫu sản phẩm"}</th>
                <th className="px-4 py-3">{lang === "en" ? "Variants" : "Màu / Size"}</th>
                <th className="px-4 py-3 text-right">{t.products.colStock}</th>
                <th className="px-4 py-2.5 text-right">{t.products.colLastCost}</th>
                <th className="px-4 py-2.5 text-right">{t.products.colDefaultPrice}</th>
                <th className="w-10 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pageItems.map((entry) => {
                const { product, variants } = entry;
                const coverUrl = covers[product.id];
                const stats = summarizeVariants(entry);
                return (
                  <tr
                    key={product.id}
                    onClick={() => {
                      setSelectedProductId(product.id);
                      setDetailTab("variants");
                    }}
                    className="group/row cursor-pointer transition-colors hover:bg-surface-hover"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-subtle text-muted">
                          {coverUrl ? (
                            <img
                              src={coverUrl}
                              alt={product.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Tag className="h-3.5 w-3.5" strokeWidth={1.75} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-foreground">
                            {product.name}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {product.category || (lang === "en" ? "Uncategorized" : "Chưa phân loại")}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-subtle">
                      <span className="font-medium tabular-nums text-foreground">
                        {variants.length}
                      </span>{" "}
                      <span className="text-muted">
                        {stats.sizes.length > 0 ? `· ${stats.sizes.slice(0, 4).join(", ")}` : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-foreground">
                      {stats.totalStock}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted">
                      {formatVnd(stats.minCost)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                      {stats.minPrice != null ? formatVnd(stats.minPrice) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <ChevronRight
                        className="inline-block h-3.5 w-3.5 text-muted/70 transition-transform duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-foreground"
                        strokeWidth={1.75}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Bar */}
      {!loading && filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-muted">
          <div className="flex items-center gap-2.5 tabular-nums">
            <span>
              {lang === "en"
                ? `Showing ${startIndex}–${endIndex} of ${filtered.length}`
                : `Hiển thị ${startIndex}–${endIndex} / ${filtered.length} mẫu`}
            </span>
            <div className="w-24">
              <Select
                uiSize="sm"
                value={String(pageSize)}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Items per page"
              >
                <option value="12">12 / {lang === "en" ? "page" : "trang"}</option>
                <option value="24">24 / {lang === "en" ? "page" : "trang"}</option>
                <option value="48">48 / {lang === "en" ? "page" : "trang"}</option>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{lang === "en" ? "Prev" : "Trước"}</span>
            </button>
            <span className="px-2.5 font-mono text-xs tabular-nums text-foreground">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
            >
              <span>{lang === "en" ? "Next" : "Sau"}</span>
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Create Product Pop-up Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        size="sm"
        title={lang === "en" ? "New product" : "Thêm mẫu sản phẩm"}
      >
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <div className="flex flex-col gap-1.5 text-xs">
            <label className="font-medium text-subtle">
              {lang === "en" ? "Product name *" : "Tên mẫu sản phẩm *"}
            </label>
            <Input
              autoFocus
              required
              placeholder={t.products.newNamePlaceholder}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 text-xs">
            <label className="font-medium text-subtle">
              {lang === "en" ? "Category (optional)" : "Phân loại (tuỳ chọn)"}
            </label>
            <Input
              placeholder={t.products.newCategoryPlaceholder}
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-border/80 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Cancel" : "Huỷ"}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.products.addProduct}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Pop-up Modal (Parisian Studio Folio Inspector) */}
      <Modal
        open={selectedItem != null}
        onClose={() => {
          setSelectedProductId(null);
          setEditingVariantPriceId(null);
        }}
        size="xl"
        bodyClassName="p-0"
        title={selectedItem?.product.name}
        subtitle={
          selectedItem
            ? `${selectedItem.product.category || (lang === "en" ? "Uncategorized" : "Chưa phân loại")} · ${selectedItem.variants.length} ${lang === "en" ? "variants" : "biến thể"}`
            : undefined
        }
      >
        {selectedItem && (() => {
          const stats = summarizeVariants(selectedItem);
          const coverUrl = covers[selectedItem.product.id];
          return (
            <div>
              {/* Studio Summary Strip with cover thumbnail */}
              <div className="flex flex-wrap items-center gap-5 border-b border-border/80 bg-surface-subtle/35 px-6 py-4">
                <div className="flex h-14 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-surface-subtle">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt={selectedItem.product.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Tag className="h-4 w-4 text-muted/50" strokeWidth={1.5} />
                  )}
                </div>

                <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "Total stock" : "Tổng tồn kho"}
                    </dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                      {stats.totalStock}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "Lowest cost" : "Giá vốn thấp nhất"}
                    </dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-subtle">
                      {formatVnd(stats.minCost)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "Retail from" : "Giá bán từ"}
                    </dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                      {formatVnd(stats.minPrice)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "Gross margin" : "Biên lợi nhuận"}
                    </dt>
                    <dd
                      className={`mt-0.5 text-lg font-semibold tabular-nums ${
                        stats.marginPct == null
                          ? "text-muted"
                          : stats.marginPct >= 45
                            ? "text-emerald-700 dark:text-emerald-400"
                            : stats.marginPct >= 30
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {stats.marginPct != null ? `${stats.marginPct}%` : "—"}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Clean underlined tabs */}
              <div className="flex items-center gap-6 border-b border-border/80 px-6 pt-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDetailTab("variants")}
                  className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 font-medium transition-colors ${
                    detailTab === "variants"
                      ? "border-[var(--accent)] text-foreground"
                      : "border-transparent text-muted hover:text-foreground"
                  }`}
                >
                  <Tag className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {lang === "en" ? "SKU Variants" : "Biến thể SKU"} (
                    {selectedItem.variants.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab("photos")}
                  className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 font-medium transition-colors ${
                    detailTab === "photos"
                      ? "border-[var(--accent)] text-foreground"
                      : "border-transparent text-muted hover:text-foreground"
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{lang === "en" ? "Photos" : "Ảnh sản phẩm"}</span>
                </button>
              </div>

              <div key={detailTab} className="animate-view-in">
                {detailTab === "variants" ? (
                  <div>
                    {/* Flush edge-to-edge variants table (zero double-boxed frame) */}
                    {selectedItem.variants.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="atelier-table-sm">
                          <thead>
                            <tr>
                              <th className="pl-6!">{t.products.colColor}</th>
                              <th>{t.products.colSize}</th>
                              <th className="text-right">{t.products.colStock}</th>
                              <th className="text-right">{t.products.colLastCost}</th>
                              <th className="text-right">{t.products.colDefaultPrice}</th>
                              <th className="w-12 pr-6!" />
                            </tr>
                          </thead>
                          <tbody>
                            {selectedItem.variants.map((v) => (
                              <tr key={v.id}>
                                <td className="whitespace-nowrap pl-6! font-medium text-foreground">
                                  {v.color || "—"}
                                </td>
                                <td className="whitespace-nowrap text-subtle">
                                  {v.size}
                                </td>
                                <td className="whitespace-nowrap text-right font-semibold tabular-nums">
                                  {v.stock_qty}
                                </td>
                                <td className="whitespace-nowrap text-right tabular-nums text-muted">
                                  {formatVnd(v.last_unit_cost_vnd)}
                                </td>
                                <td className="whitespace-nowrap text-right tabular-nums">
                                  {editingVariantPriceId === v.id ? (
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editingVariantPriceInput}
                                      onChange={(e) => setEditingVariantPriceInput(e.target.value)}
                                      onBlur={() => void handleSaveVariantPrice(v)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          void handleSaveVariantPrice(v);
                                        } else if (e.key === "Escape") {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setEditingVariantPriceId(null);
                                        }
                                      }}
                                      placeholder="0"
                                      className="h-7 w-28 rounded-lg border border-accent bg-surface px-2 text-right text-xs tabular-nums text-foreground outline-none ring-2 ring-accent/15"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setEditingVariantPriceId(v.id);
                                        setEditingVariantPriceInput(
                                          v.default_sale_price_vnd != null
                                            ? String(v.default_sale_price_vnd)
                                            : ""
                                        );
                                      }}
                                      title={
                                        lang === "en"
                                          ? "Click to edit default sale price"
                                          : "Bấm để sửa nhanh giá bán mặc định"
                                      }
                                      className="group/price inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-right transition-colors hover:bg-surface-subtle"
                                    >
                                      <span
                                        className={
                                          v.default_sale_price_vnd == null
                                            ? "text-accent"
                                            : "font-medium text-foreground"
                                        }
                                      >
                                        {v.default_sale_price_vnd != null
                                          ? formatVnd(v.default_sale_price_vnd)
                                          : lang === "en"
                                            ? "Set price"
                                            : "Đặt giá"}
                                      </span>
                                      <Pencil
                                        className="h-3 w-3 text-muted opacity-50 transition-opacity group-hover/price:opacity-100"
                                        strokeWidth={1.75}
                                      />
                                    </button>
                                  )}
                                </td>
                                <td className="whitespace-nowrap pr-6! text-right">
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteVariant(v)}
                                    disabled={busy}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                                    aria-label={t.order.deleteOrder}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="py-10 text-center text-xs text-muted">
                        {lang === "en"
                          ? "No variants yet. Add a color and size below."
                          : "Chưa có biến thể nào. Thêm màu và size bên dưới."}
                      </p>
                    )}

                    {/* Clean hairline-separated Add Variant footer */}
                    <form
                      onSubmit={(e) => handleAddVariant(e, selectedItem.product.id)}
                      className="grid grid-cols-1 gap-3 border-t border-border/80 bg-surface-subtle/25 px-6 py-4 sm:grid-cols-4"
                    >
                      <div className="flex flex-col gap-1.5 text-xs">
                        <label className="font-medium text-subtle">{t.products.colColor}</label>
                        <Input
                          placeholder={t.products.colorPlaceholder}
                          value={vColor}
                          onChange={(e) => setVColor(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 text-xs">
                        <label className="font-medium text-subtle">{t.products.colSize}</label>
                        <Input
                          placeholder={t.products.sizePlaceholder}
                          value={vSize}
                          onChange={(e) => setVSize(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 text-xs">
                        <label className="font-medium text-subtle">
                          {t.products.colDefaultPrice}
                        </label>
                        <Input
                          className="tabular-nums"
                          placeholder={t.products.salePricePlaceholder}
                          value={vSalePrice}
                          onChange={(e) => setVSalePrice(e.target.value)}
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          disabled={busy}
                          className="btn-accent inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>{t.products.saveSku}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                ) : (
                  <div className="px-6 py-5">
                    <AttachmentGallery
                      entityType="product"
                      entityId={selectedItem.product.id}
                      title={
                        lang === "en"
                          ? "Product photos (optional)"
                          : "Ảnh sản phẩm (không bắt buộc)"
                      }
                      onChanged={() => void refresh()}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={pendingDeleteVariant != null}
        onClose={() => setPendingDeleteVariant(null)}
        onConfirm={() => {
          if (pendingDeleteVariant) {
            void handleDeleteVariant(pendingDeleteVariant.id);
          }
        }}
        busy={busy}
        title={lang === "en" ? "Delete SKU variant?" : "Xoá biến thể SKU?"}
        description={
          pendingDeleteVariant
            ? lang === "en"
              ? `Remove variant "${pendingDeleteVariant.color || "—"} / ${pendingDeleteVariant.size}"? Variants already linked to purchase or sale orders cannot be deleted.`
              : `Xoá biến thể "${pendingDeleteVariant.color || "—"} / ${pendingDeleteVariant.size}"? Các biến thể đã phát sinh trong đơn nhập hoặc phiếu bán sẽ không thể xoá.`
            : undefined
        }
        confirmLabel={lang === "en" ? "Delete" : "Xoá"}
      />
    </div>
  );
}
