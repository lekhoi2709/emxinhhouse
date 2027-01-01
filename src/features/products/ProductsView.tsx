import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  GitMerge,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { EmptyState, TableSkeleton } from "@/components/ui/TableSkeleton";
import { useToast } from "@/components/ui/Toast";
import {
  getCachedRelativeImageDataUrl,
  listAttachments,
  readRelativeImageDataUrl,
} from "@/features/attachments/api";
import { cn } from "@/lib/cn";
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
  mergeProducts,
  updateProduct,
  updateVariant,
} from "./api";
import { ProductPhotoCarousel } from "./ProductPhotoCarousel";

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

function parseOptionTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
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
  const [newAvailableColors, setNewAvailableColors] = useState("");
  const [newAvailableSizes, setNewAvailableSizes] = useState("");

  // Product Detail Modal (Photos Carousel + Live Stock Availability & Variants)
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [detailColorFilter, setDetailColorFilter] = useState<string>("all");
  const [detailSizeFilter, setDetailSizeFilter] = useState<string>("all");
  const [detailStockFilter, setDetailStockFilter] = useState<
    "all" | "in_stock" | "out"
  >("all");
  const [editingProductInfo, setEditingProductInfo] = useState(false);
  const [editProdName, setEditProdName] = useState("");
  const [editProdCategory, setEditProdCategory] = useState("");
  const [editProdColors, setEditProdColors] = useState("");
  const [editProdSizes, setEditProdSizes] = useState("");
  const [editProdDescription, setEditProdDescription] = useState("");
  const [editingVariantId, setEditingVariantId] = useState<number | null>(null);
  const [editVarColor, setEditVarColor] = useState("");
  const [editVarSize, setEditVarSize] = useState("");
  const [editVarSku, setEditVarSku] = useState("");
  const [editVarPrice, setEditVarPrice] = useState("");
  const [editVarNote, setEditVarNote] = useState("");
  const [vColor, setVColor] = useState("");
  const [vSize, setVSize] = useState("Freesize");
  const [vSalePrice, setVSalePrice] = useState("");
  const [editingVariantPriceId, setEditingVariantPriceId] = useState<number | null>(null);
  const [editingVariantPriceInput, setEditingVariantPriceInput] = useState("");
  const [pendingDeleteVariant, setPendingDeleteVariant] = useState<ProductVariant | null>(null);

  // Merge Duplicate Product Modal
  const [mergeSourceId, setMergeSourceId] = useState<number | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<number | null>(null);
  const [mergeQuery, setMergeQuery] = useState("");
  const [mergeSourcePhotoCount, setMergeSourcePhotoCount] = useState<number | null>(null);
  const [merging, setMerging] = useState(false);

  function openMergeModal(sourceId: number) {
    setMergeSourceId(sourceId);
    setMergeTargetId(null);
    setMergeQuery("");
    setMergeSourcePhotoCount(null);
    void listAttachments("product", sourceId)
      .then((list) =>
        setMergeSourcePhotoCount(
          list.filter((a) => (a.mime_type ?? "").startsWith("image/")).length
        )
      )
      .catch(() => setMergeSourcePhotoCount(0));
  }

  async function handleConfirmMerge() {
    if (mergeSourceId == null || mergeTargetId == null) return;
    setMerging(true);
    setError(null);
    try {
      const targetId = mergeTargetId;
      const res = await mergeProducts(mergeSourceId, targetId);
      setMergeSourceId(null);
      setMergeTargetId(null);
      await refresh();
      openProductDetail(targetId);
      toast.success(
        lang === "en"
          ? `Merged product: ${res.variants_moved} moved, ${res.variants_merged} consolidated, ${res.attachments_moved} photos transferred.`
          : `Đã gộp sản phẩm: chuyển ${res.variants_moved} biến thể, cộng dồn ${res.variants_merged} biến thể trùng, chuyển ${res.attachments_moved} ảnh.`
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setMerging(false);
    }
  }

  function openProductDetail(productId: number) {
    setSelectedProductId(productId);
    setDetailColorFilter("all");
    setDetailSizeFilter("all");
    setDetailStockFilter("all");
    setEditingProductInfo(false);
    setEditingVariantId(null);
    setEditingVariantPriceId(null);
  }

  function startEditingProduct(item: ProductWithVariants) {
    setEditProdName(item.product.name);
    setEditProdCategory(item.product.category ?? "");
    setEditProdColors(item.product.available_colors ?? "");
    setEditProdSizes(item.product.available_sizes ?? "");
    setEditProdDescription(item.product.description ?? "");
    setEditingProductInfo(true);
  }

  async function handleSaveProductInfo(e: React.FormEvent, productId: number) {
    e.preventDefault();
    if (!editProdName.trim()) {
      setError(t.products.newNameErr);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateProduct(productId, {
        name: editProdName.trim(),
        category: editProdCategory.trim() || null,
        description: editProdDescription.trim() || null,
        available_colors: editProdColors.trim() || null,
        available_sizes: editProdSizes.trim() || null,
      });
      setEditingProductInfo(false);
      toast.success(
        lang === "en" ? "Product details updated." : "Đã cập nhật thông tin sản phẩm."
      );
      await refresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function startEditingVariant(v: ProductVariant) {
    setEditingVariantPriceId(null);
    setEditingVariantId(v.id);
    setEditVarColor(v.color);
    setEditVarSize(v.size);
    setEditVarSku(v.sku_code ?? "");
    setEditVarPrice(
      v.default_sale_price_vnd != null ? String(v.default_sale_price_vnd) : ""
    );
    setEditVarNote(v.note ?? "");
  }

  async function handleSaveVariantFull(e: React.FormEvent, variantId: number) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await updateVariant(variantId, {
        color: editVarColor.trim(),
        size: editVarSize.trim() || "Freesize",
        sku_code: editVarSku.trim(),
        default_sale_price_vnd: editVarPrice.trim() ? parseVnd(editVarPrice) : null,
        note: editVarNote.trim(),
      });
      setEditingVariantId(null);
      toast.success(
        lang === "en" ? "SKU variant updated." : "Đã cập nhật thông tin biến thể SKU."
      );
      await refresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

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
        available_colors: newAvailableColors.trim() || null,
        available_sizes: newAvailableSizes.trim() || null,
      });
      setNewName("");
      setNewCategory("");
      setNewAvailableColors("");
      setNewAvailableSizes("");
      setCreateOpen(false);
      toast.success(
        lang === "en" ? `Added "${created.name}".` : `Đã thêm mẫu "${created.name}".`
      );
      await refresh();
      openProductDetail(created.id);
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
                onClick={() => openProductDetail(product.id)}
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
                    onClick={() => openProductDetail(product.id)}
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-medium text-subtle">
                {lang === "en" ? "Catalog colors" : "Màu sắc vốn có"}
              </label>
              <Input
                placeholder={lang === "en" ? "e.g. Black, White, Pink" : "vd: Đen, Trắng, Hồng"}
                value={newAvailableColors}
                onChange={(e) => setNewAvailableColors(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-medium text-subtle">
                {lang === "en" ? "Catalog sizes" : "Size vốn có"}
              </label>
              <Input
                placeholder={lang === "en" ? "e.g. S, M, L, XL" : "vd: S, M, L, XL"}
                value={newAvailableSizes}
                onChange={(e) => setNewAvailableSizes(e.target.value)}
              />
            </div>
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

      {/* Product Detail Pop-up Modal (Pinned Left Lookbook Carousel + Scrollable Right Product Sheet) */}
      <Modal
        open={selectedItem != null}
        onClose={() => {
          setSelectedProductId(null);
          setEditingProductInfo(false);
          setEditingVariantId(null);
          setEditingVariantPriceId(null);
        }}
        size="2xl"
        bodyClassName="p-0 flex flex-col lg:overflow-hidden"
        title={lang === "en" ? "Product detail" : "Chi tiết sản phẩm"}
        subtitle={
          selectedItem
            ? `${selectedItem.variants.length} ${lang === "en" ? "SKU variants" : "biến thể SKU"}`
            : undefined
        }
      >
        {selectedItem && (() => {
          const stats = summarizeVariants(selectedItem);
          const defaultColorLabel = lang === "en" ? "Default" : "Mặc định";

          // Build ONE unified Color & Size model combining catalog options + live variant stock
          const variantMatchesColor = (v: ProductVariant, targetColor: string) => {
            const needle = targetColor.toLowerCase();
            const raw = (v.color.trim() || defaultColorLabel).toLowerCase();
            if (raw === needle) return true;
            return parseOptionTokens(v.color).some((tok) => tok.toLowerCase() === needle);
          };

          const variantMatchesSize = (v: ProductVariant, targetSize: string) => {
            const needle = targetSize.toLowerCase();
            const raw = v.size.trim().toLowerCase();
            if (raw === needle) return true;
            return parseOptionTokens(v.size).some((tok) => tok.toLowerCase() === needle);
          };

          const colorOrder: string[] = [];
          const seenColorLower = new Set<string>();
          const pushColor = (c: string) => {
            const trimmed = c.trim();
            if (!trimmed) return;
            const low = trimmed.toLowerCase();
            if (!seenColorLower.has(low)) {
              seenColorLower.add(low);
              colorOrder.push(trimmed);
            }
          };
          for (const c of parseOptionTokens(selectedItem.product.available_colors)) {
            pushColor(c);
          }
          for (const v of selectedItem.variants) {
            const toks = parseOptionTokens(v.color);
            if (toks.length > 0) toks.forEach(pushColor);
            else pushColor(defaultColorLabel);
          }

          const unifiedColors = colorOrder
            .map((color) => {
              const matching = selectedItem.variants.filter((v) =>
                variantMatchesColor(v, color)
              );
              const stockQty = matching.reduce(
                (sum, v) => sum + Math.max(0, v.stock_qty),
                0
              );
              return { color, stockQty, hasVariant: matching.length > 0 };
            })
            .sort((a, b) => {
              if ((b.stockQty > 0 ? 1 : 0) !== (a.stockQty > 0 ? 1 : 0)) {
                return b.stockQty > 0 ? 1 : -1;
              }
              return b.stockQty - a.stockQty;
            });

          const variantsForSelectedColor =
            detailColorFilter === "all"
              ? selectedItem.variants
              : selectedItem.variants.filter((v) =>
                  variantMatchesColor(v, detailColorFilter)
                );

          const sizeOrder: string[] = [];
          const seenSizeLower = new Set<string>();
          const pushSize = (s: string) => {
            const trimmed = s.trim();
            if (!trimmed) return;
            const low = trimmed.toLowerCase();
            if (!seenSizeLower.has(low)) {
              seenSizeLower.add(low);
              sizeOrder.push(trimmed);
            }
          };
          for (const s of parseOptionTokens(selectedItem.product.available_sizes)) {
            pushSize(s);
          }
          for (const v of selectedItem.variants) {
            parseOptionTokens(v.size).forEach(pushSize);
          }

          const unifiedSizes = sizeOrder.map((size) => {
            const matching = variantsForSelectedColor.filter((v) =>
              variantMatchesSize(v, size)
            );
            const stockQty = matching.reduce(
              (sum, v) => sum + Math.max(0, v.stock_qty),
              0
            );
            return { size, stockQty };
          });

          const variantsForSelection = variantsForSelectedColor.filter((v) => {
            if (detailSizeFilter === "all") return true;
            return variantMatchesSize(v, detailSizeFilter);
          });

          const selTotalStock = variantsForSelection.reduce(
            (sum, v) => sum + Math.max(0, v.stock_qty),
            0
          );
          const selCosts = variantsForSelection
            .map((v) => v.last_unit_cost_vnd)
            .filter((n): n is number => n != null && n > 0);
          const selPrices = variantsForSelection
            .map((v) => v.default_sale_price_vnd)
            .filter((n): n is number => n != null && n > 0);
          const selMinCost = selCosts.length > 0 ? Math.min(...selCosts) : null;
          const selMaxCost = selCosts.length > 0 ? Math.max(...selCosts) : null;
          const selMinPrice = selPrices.length > 0 ? Math.min(...selPrices) : null;
          const selMaxPrice = selPrices.length > 0 ? Math.max(...selPrices) : null;
          const selMarginPct =
            selMinCost != null && selMinPrice != null && selMinPrice > 0
              ? Math.round(((selMinPrice - selMinCost) / selMinPrice) * 100)
              : null;

          const inStockColorCount = unifiedColors.filter(
            (c) => c.stockQty > 0
          ).length;
          const inStockVariantsCount = variantsForSelection.filter(
            (v) => v.stock_qty > 0
          ).length;
          const outOfStockVariantsCount =
            variantsForSelection.length - inStockVariantsCount;

          const filteredVariants = variantsForSelection.filter((v) => {
            if (detailStockFilter === "in_stock") return v.stock_qty > 0;
            if (detailStockFilter === "out") return v.stock_qty <= 0;
            return true;
          });

          const hasSelectionFilter =
            detailColorFilter !== "all" || detailSizeFilter !== "all";

          return (
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
              {/* LEFT COLUMN: Pinned Lookbook Carousel (never scrolls; syncs with selected Color) */}
              <div className="border-b border-border/80 bg-surface-subtle/25 p-5 lg:col-span-5 lg:overflow-hidden lg:border-b-0 lg:border-r">
                <ProductPhotoCarousel
                  productId={selectedItem.product.id}
                  productName={selectedItem.product.name}
                  selectedColor={detailColorFilter}
                  availableColors={unifiedColors.map((c) => c.color)}
                  colorToDotHex={colorToDotHex}
                  onSelectColor={setDetailColorFilter}
                  onChanged={() => void refresh()}
                />
              </div>

              {/* RIGHT COLUMN: Independent Scrollable Product Identity + Unified Color×Size + Zero-Overflow SKU Ledger */}
              <div className="flex min-h-0 flex-col lg:col-span-7 lg:overflow-y-auto">
                {/* Editorial Product Identity Block — edits cleanly in place */}
                <div className="border-b border-border/80 px-5 py-4">
                  {editingProductInfo ? (
                    <form
                      onSubmit={(e) =>
                        void handleSaveProductInfo(e, selectedItem.product.id)
                      }
                      className="space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          autoFocus
                          required
                          value={editProdName}
                          onChange={(e) => setEditProdName(e.target.value)}
                          placeholder={t.products.newNamePlaceholder}
                          className="min-w-[200px] flex-1 font-display text-[15px] font-medium"
                        />
                        <Input
                          value={editProdCategory}
                          onChange={(e) => setEditProdCategory(e.target.value)}
                          placeholder={
                            lang === "en" ? "Category" : "Phân loại"
                          }
                          className="w-36"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="flex flex-col gap-1 text-[11px]">
                          <span className="font-medium text-subtle">
                            {lang === "en"
                              ? "Catalog colors (comma separated)"
                              : "Màu sắc vốn có (cách nhau dấu phẩy)"}
                          </span>
                          <Input
                            uiSize="sm"
                            value={editProdColors}
                            onChange={(e) => setEditProdColors(e.target.value)}
                            placeholder={
                              lang === "en"
                                ? "Black, White, Pink..."
                                : "Đen, Trắng, Hồng, Be..."
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1 text-[11px]">
                          <span className="font-medium text-subtle">
                            {lang === "en"
                              ? "Catalog sizes (comma separated)"
                              : "Size vốn có (cách nhau dấu phẩy)"}
                          </span>
                          <Input
                            uiSize="sm"
                            value={editProdSizes}
                            onChange={(e) => setEditProdSizes(e.target.value)}
                            placeholder="XS, S, M, L, XL"
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={editProdDescription}
                        onChange={(e) => setEditProdDescription(e.target.value)}
                        placeholder={
                          lang === "en"
                            ? "Material, fit notes, care instructions..."
                            : "Mô tả chất liệu, form dáng, lưu ý bảo quản..."
                        }
                        className="w-full rounded-lg border border-border-strong/90 bg-surface px-3 py-1.5 text-xs leading-relaxed text-foreground outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingProductInfo(false)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{lang === "en" ? "Cancel" : "Huỷ"}</span>
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="btn-accent inline-flex h-7 items-center gap-1 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>{lang === "en" ? "Save" : "Lưu"}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-[19px] font-medium leading-snug text-foreground">
                            {selectedItem.product.name}
                          </h3>
                          {selectedItem.product.category && (
                            <span className="inline-flex items-center rounded-full border border-border/85 bg-surface-subtle/70 px-2.5 py-0.5 text-[11px] font-medium text-subtle">
                              {selectedItem.product.category}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          {selectedItem.product.description || (
                            <span className="italic opacity-75">
                              {lang === "en"
                                ? "No fabric or fit notes yet."
                                : "Chưa có mô tả chất liệu, form dáng."}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => openMergeModal(selectedItem.product.id)}
                            title={
                              lang === "en"
                                ? "Merge this duplicate product into another product"
                                : "Gộp sản phẩm trùng này vào một sản phẩm gốc"
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/90 bg-surface px-2.5 text-[11.5px] font-medium text-subtle transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground"
                          >
                            <GitMerge className="h-3 w-3" strokeWidth={1.75} />
                            <span>{lang === "en" ? "Merge" : "Gộp"}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditingProduct(selectedItem)}
                          title={
                            lang === "en"
                              ? "Edit name, category, catalog colors/sizes, description"
                              : "Sửa tên, phân loại, màu/size vốn có, mô tả"
                          }
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/90 bg-surface px-2.5 text-[11.5px] font-medium text-subtle transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground"
                        >
                          <Pencil className="h-3 w-3" strokeWidth={1.75} />
                          <span>{lang === "en" ? "Edit" : "Sửa"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact Studio KPI Strip (updates live for selected Color × Size) */}
                <dl className="grid grid-cols-2 gap-x-5 gap-y-3 border-b border-border/80 bg-surface-subtle/30 px-5 py-3.5 sm:grid-cols-4">
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {hasSelectionFilter
                        ? lang === "en"
                          ? "Selected stock"
                          : "Tồn đang chọn"
                        : lang === "en"
                          ? "In stock"
                          : "Có sẵn hàng"}
                    </dt>
                    <dd
                      className={cn(
                        "mt-0.5 text-lg font-semibold tabular-nums",
                        selTotalStock > 0 ? "text-foreground" : "text-muted"
                      )}
                    >
                      {selTotalStock}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {lang === "en" ? "Available" : "Màu · Phân loại sẵn"}
                    </dt>
                    <dd className="mt-0.5 text-[13.5px] font-semibold tabular-nums text-foreground">
                      {inStockVariantsCount > 0 ? (
                        lang === "en" ? (
                          `${inStockColorCount} col · ${inStockVariantsCount} SKU`
                        ) : (
                          `${inStockColorCount} màu · ${inStockVariantsCount} SKU`
                        )
                      ) : (
                        <span className="text-muted">
                          {lang === "en" ? "Sold out" : "Hết hàng"}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {selMinCost != null &&
                      selMaxCost != null &&
                      selMinCost !== selMaxCost
                        ? lang === "en"
                          ? "Cost range"
                          : "Giá vốn từ"
                        : lang === "en"
                          ? "Unit cost"
                          : "Giá vốn"}
                    </dt>
                    <dd className="mt-0.5 text-[14.5px] font-semibold tabular-nums text-subtle">
                      {formatVnd(selMinCost)}
                      {selMinCost != null &&
                      selMaxCost != null &&
                      selMinCost !== selMaxCost
                        ? "+"
                        : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-muted">
                      {selMinPrice != null &&
                      selMaxPrice != null &&
                      selMinPrice !== selMaxPrice
                        ? lang === "en"
                          ? "Retail from"
                          : "Giá bán từ"
                        : lang === "en"
                          ? "Retail price"
                          : "Giá bán"}
                    </dt>
                    <dd className="mt-0.5 flex items-baseline gap-1.5 text-[14.5px] font-semibold tabular-nums text-foreground">
                      <span>
                        {formatVnd(selMinPrice)}
                        {selMinPrice != null &&
                        selMaxPrice != null &&
                        selMinPrice !== selMaxPrice
                          ? "+"
                          : ""}
                      </span>
                      {selMarginPct != null && (
                        <span
                          className={cn(
                            "text-[11px] font-medium",
                            selMarginPct >= 45
                              ? "text-emerald-700 dark:text-emerald-400"
                              : selMarginPct >= 30
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {selMarginPct}%
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                {/* SINGLE UNIFIED COLOR & SIZE SELECTOR (Catalog Options + Live Stock Status in ONE place) */}
                <div className="border-b border-border/80 px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-[14.5px] font-medium text-foreground">
                      {lang === "en" ? "Colors & Sizes" : "Màu sắc & Size"}
                    </h4>
                    <div className="flex items-center gap-3 text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        <span>{lang === "en" ? "In stock" : "Có sẵn"}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full border border-dashed border-muted/80" />
                        <span>
                          {lang === "en" ? "Catalog / Out" : "Mẫu có · Hết"}
                        </span>
                      </span>
                    </div>
                  </div>

                  {unifiedColors.length === 0 && unifiedSizes.length === 0 ? (
                    <p className="mt-2.5 text-xs text-muted">
                      {lang === "en"
                        ? "No colors or sizes yet. Click Edit to list catalog options or add a variant below."
                        : "Chưa có màu/size. Bấm Sửa để khai báo màu & size vốn có hoặc thêm biến thể ở cuối khung."}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {/* Unified Color Row */}
                      {unifiedColors.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 w-9 shrink-0 text-[11px] font-medium text-muted">
                            {lang === "en" ? "Color" : "Màu"}
                          </span>
                          {unifiedColors.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setDetailColorFilter("all")}
                              className={cn(
                                "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors",
                                detailColorFilter === "all"
                                  ? "border-accent bg-accent-soft text-accent"
                                  : "border-border/90 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                              )}
                            >
                              <span>{lang === "en" ? "All" : "Tất cả"}</span>
                              <span className="tabular-nums opacity-75">
                                ({stats.totalStock})
                              </span>
                            </button>
                          )}
                          {unifiedColors.map((c) => {
                            const active = detailColorFilter === c.color;
                            const stocked = c.stockQty > 0;
                            return (
                              <button
                                key={c.color}
                                type="button"
                                onClick={() =>
                                  setDetailColorFilter(active ? "all" : c.color)
                                }
                                title={
                                  stocked
                                    ? `${c.color}: ${lang === "en" ? `${c.stockQty} in stock` : `còn ${c.stockQty} cái`}`
                                    : `${c.color}: ${lang === "en" ? "Offered by style (0 in stock)" : "mẫu có màu này (hiện 0 trong kho)"}`
                                }
                                className={cn(
                                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] transition-colors",
                                  active
                                    ? "border-accent bg-accent-soft font-medium text-accent"
                                    : stocked
                                      ? "border-border-strong/90 bg-surface font-medium text-foreground shadow-2xs hover:bg-surface-hover"
                                      : "border-dashed border-border/85 bg-surface-subtle/45 text-muted hover:text-foreground"
                                )}
                              >
                                <span
                                  style={{
                                    backgroundColor: colorToDotHex(c.color),
                                  }}
                                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-border-strong/70"
                                />
                                <span>{c.color}</span>
                                <span
                                  className={cn(
                                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                                    stocked
                                      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                                      : "text-muted/80"
                                  )}
                                >
                                  {c.stockQty}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Unified Interactive Size Row (clickable to filter price, cost & SKUs by size) */}
                      {unifiedSizes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 w-9 shrink-0 text-[11px] font-medium text-muted">
                            Size
                          </span>
                          {unifiedSizes.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setDetailSizeFilter("all")}
                              className={cn(
                                "inline-flex h-7 items-center rounded-lg border px-2.5 text-[11.5px] font-medium transition-colors",
                                detailSizeFilter === "all"
                                  ? "border-accent bg-accent-soft text-accent"
                                  : "border-border/90 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                              )}
                            >
                              {lang === "en" ? "All" : "Tất cả"}
                            </button>
                          )}
                          {unifiedSizes.map((s) => {
                            const active = detailSizeFilter === s.size;
                            const stocked = s.stockQty > 0;
                            return (
                              <button
                                key={s.size}
                                type="button"
                                onClick={() =>
                                  setDetailSizeFilter(active ? "all" : s.size)
                                }
                                title={
                                  stocked
                                    ? `Size ${s.size}: ${lang === "en" ? `${s.stockQty} in stock · Click to check price` : `còn ${s.stockQty} cái · Bấm để xem giá & SKU`}`
                                    : `Size ${s.size}: ${lang === "en" ? "Offered by style (0 in stock)" : "mẫu có size này (hiện 0 trong kho)"}`
                                }
                                className={cn(
                                  "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs tabular-nums transition-colors",
                                  active
                                    ? "border-accent bg-accent-soft font-medium text-accent"
                                    : stocked
                                      ? "border-border-strong/90 bg-surface font-medium text-foreground shadow-2xs hover:bg-surface-hover"
                                      : "border-dashed border-border/85 bg-surface-subtle/45 text-muted hover:text-foreground"
                                )}
                              >
                                <span>{s.size}</span>
                                <span
                                  className={cn(
                                    "rounded px-1 py-0.5 text-[10px] font-semibold leading-none",
                                    stocked
                                      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                                      : "text-muted/75"
                                  )}
                                >
                                  {s.stockQty}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* SKU Pricing & Management Table — Zero Horizontal Overflow so Edit & Delete are ALWAYS visible */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 px-5 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-subtle">
                      {lang === "en" ? "SKU Variants" : "Danh sách biến thể SKU"}
                    </span>
                    {detailColorFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => setDetailColorFilter("all")}
                        className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium text-accent hover:opacity-85"
                      >
                        <span>{detailColorFilter}</span>
                        <X className="h-2.5 w-2.5" strokeWidth={2} />
                      </button>
                    )}
                    {detailSizeFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => setDetailSizeFilter("all")}
                        className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium text-accent hover:opacity-85"
                      >
                        <span>Size {detailSizeFilter}</span>
                        <X className="h-2.5 w-2.5" strokeWidth={2} />
                      </button>
                    )}
                  </div>
                  <div className="inline-flex h-7 items-center rounded-lg border border-border/85 bg-surface-subtle/80 p-0.5 text-[11px]">
                    {(
                      [
                        {
                          id: "all",
                          label:
                            lang === "en"
                              ? `All (${variantsForSelection.length})`
                              : `Tất cả (${variantsForSelection.length})`,
                        },
                        {
                          id: "in_stock",
                          label:
                            lang === "en"
                              ? `In stock (${inStockVariantsCount})`
                              : `Có sẵn (${inStockVariantsCount})`,
                        },
                        {
                          id: "out",
                          label:
                            lang === "en"
                              ? `Out (${outOfStockVariantsCount})`
                              : `Hết (${outOfStockVariantsCount})`,
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDetailStockFilter(opt.id)}
                        className={cn(
                          "inline-flex h-full items-center rounded-md px-2 font-medium transition-colors",
                          detailStockFilter === opt.id
                            ? "bg-surface text-foreground shadow-2xs"
                            : "text-muted hover:text-foreground"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredVariants.length > 0 ? (
                  <table className="atelier-table-sm table-fixed">
                    <thead>
                      <tr>
                        <th className="pl-5!">
                          {lang === "en" ? "Color / Size" : "Màu · Size"}
                        </th>
                        <th className="w-14 text-right">{t.products.colStock}</th>
                        <th className="w-24 text-right">
                          {lang === "en" ? "Cost" : "Giá vốn"}
                        </th>
                        <th className="w-28 text-right">
                          {lang === "en" ? "Sale price" : "Giá bán"}
                        </th>
                        <th className="w-[74px] pr-4! text-right" />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVariants.map((v) => {
                        const isEditingRow = editingVariantId === v.id;
                        return (
                          <tr key={v.id}>
                            {isEditingRow ? (
                              <td
                                colSpan={5}
                                className="bg-surface-subtle/45 px-5! py-3!"
                              >
                                <form
                                  onSubmit={(e) =>
                                    void handleSaveVariantFull(e, v.id)
                                  }
                                  className="space-y-2.5"
                                >
                                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                    <div className="flex flex-col gap-1 text-[11px]">
                                      <span className="font-medium text-subtle">
                                        {t.products.colColor}
                                      </span>
                                      <Input
                                        uiSize="sm"
                                        value={editVarColor}
                                        onChange={(e) =>
                                          setEditVarColor(e.target.value)
                                        }
                                        placeholder={t.products.colorPlaceholder}
                                      />
                                    </div>
                                    <div className="flex flex-col gap-1 text-[11px]">
                                      <span className="font-medium text-subtle">
                                        {t.products.colSize}
                                      </span>
                                      <Input
                                        uiSize="sm"
                                        value={editVarSize}
                                        onChange={(e) =>
                                          setEditVarSize(e.target.value)
                                        }
                                        placeholder={t.products.sizePlaceholder}
                                      />
                                    </div>
                                    <div className="flex flex-col gap-1 text-[11px]">
                                      <span className="font-medium text-subtle">
                                        {lang === "en" ? "SKU code" : "Mã SKU"}
                                      </span>
                                      <Input
                                        uiSize="sm"
                                        className="font-mono"
                                        value={editVarSku}
                                        onChange={(e) =>
                                          setEditVarSku(e.target.value)
                                        }
                                        placeholder="VD: RM-DEN-S"
                                      />
                                    </div>
                                    <div className="flex flex-col gap-1 text-[11px]">
                                      <span className="font-medium text-subtle">
                                        {t.products.colDefaultPrice}
                                      </span>
                                      <Input
                                        uiSize="sm"
                                        className="tabular-nums"
                                        value={editVarPrice}
                                        onChange={(e) =>
                                          setEditVarPrice(e.target.value)
                                        }
                                        placeholder="0"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Input
                                      uiSize="sm"
                                      className="min-w-[160px] flex-1"
                                      value={editVarNote}
                                      onChange={(e) =>
                                        setEditVarNote(e.target.value)
                                      }
                                      placeholder={
                                        lang === "en"
                                          ? "Variant note (optional)..."
                                          : "Ghi chú biến thể (tuỳ chọn)..."
                                      }
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setEditingVariantId(null)}
                                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                                    >
                                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                                      <span>{lang === "en" ? "Cancel" : "Huỷ"}</span>
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={busy}
                                      className="btn-accent inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                                    >
                                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                      <span>{lang === "en" ? "Save" : "Lưu"}</span>
                                    </button>
                                  </div>
                                </form>
                              </td>
                            ) : (
                              <>
                                <td
                                  className="min-w-0 overflow-hidden pl-5!"
                                  title={`${v.color || "—"} · ${v.size}${v.sku_code ? ` (${v.sku_code})` : ""}${v.note ? ` — ${v.note}` : ""}`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      style={{
                                        backgroundColor: colorToDotHex(v.color),
                                      }}
                                      className="h-2 w-2 shrink-0 rounded-full border border-border-strong/70"
                                    />
                                    <span className="truncate font-medium text-foreground">
                                      {v.color || "—"}
                                    </span>
                                    <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 text-[10.5px] font-medium text-subtle">
                                      {v.size}
                                    </span>
                                  </div>
                                  {(v.sku_code || v.note) && (
                                    <p className="mt-0.5 truncate text-[10.5px] text-muted">
                                      {v.sku_code ? `${v.sku_code}` : ""}
                                      {v.sku_code && v.note ? " · " : ""}
                                      {v.note ?? ""}
                                    </p>
                                  )}
                                </td>
                                <td
                                  className={cn(
                                    "whitespace-nowrap text-right font-semibold tabular-nums",
                                    v.stock_qty > 0
                                      ? "text-emerald-700 dark:text-emerald-400"
                                      : "text-muted"
                                  )}
                                >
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
                                      onChange={(e) =>
                                        setEditingVariantPriceInput(
                                          e.target.value
                                        )
                                      }
                                      onBlur={() =>
                                        void handleSaveVariantPrice(v)
                                      }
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
                                      className="h-7 w-full rounded-lg border border-accent bg-surface px-2 text-right text-xs tabular-nums text-foreground outline-none ring-2 ring-accent/15"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setEditingVariantId(null);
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
                                      className="inline-flex items-center rounded-lg px-1.5 py-0.5 text-right transition-colors hover:bg-surface-subtle"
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
                                    </button>
                                  )}
                                </td>
                                <td className="whitespace-nowrap pr-4! text-right">
                                  <div className="inline-flex items-center justify-end gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => startEditingVariant(v)}
                                      disabled={busy}
                                      title={
                                        lang === "en"
                                          ? "Edit color, size, SKU, note"
                                          : "Sửa màu, size, mã SKU, ghi chú"
                                      }
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground"
                                    >
                                      <Pencil
                                        className="h-3.5 w-3.5"
                                        strokeWidth={1.75}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setPendingDeleteVariant(v)}
                                      disabled={busy}
                                      title={lang === "en" ? "Delete variant" : "Xoá biến thể"}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                                      aria-label={t.order.deleteOrder}
                                    >
                                      <Trash2
                                        className="h-3.5 w-3.5"
                                        strokeWidth={1.75}
                                      />
                                    </button>
                                  </div>
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="py-7 text-center text-xs text-muted">
                    {lang === "en"
                      ? "No matching variants for this filter."
                      : "Không có biến thể nào khớp bộ lọc đang chọn."}
                  </p>
                )}

                {/* Clean hairline-separated Add Variant footer */}
                <form
                  onSubmit={(e) => handleAddVariant(e, selectedItem.product.id)}
                  className="mt-auto grid grid-cols-1 gap-2.5 border-t border-border/80 bg-surface-subtle/25 px-5 py-4 sm:grid-cols-4"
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
            </div>
          );
        })()}
      </Modal>

      {/* Merge Duplicate Product Modal */}
      <Modal
        open={mergeSourceId != null}
        onClose={() => {
          if (!merging) {
            setMergeSourceId(null);
            setMergeTargetId(null);
          }
        }}
        size="md"
        title={lang === "en" ? "Merge duplicate product" : "Gộp sản phẩm bị trùng"}
        subtitle={
          lang === "en"
            ? "Move all variants, order history, sales, stock, and photos into one kept product."
            : "Chuyển toàn bộ biến thể, lịch sử nhập/bán, tồn kho và ảnh sang sản phẩm giữ lại."
        }
      >
        {(() => {
          const sourceItem = items.find((i) => i.product.id === mergeSourceId) ?? null;
          if (!sourceItem) return null;
          const targetItem = items.find((i) => i.product.id === mergeTargetId) ?? null;
          const q = mergeQuery.trim().toLowerCase();
          const candidates = items.filter(
            (i) =>
              i.product.id !== sourceItem.product.id &&
              (!q ||
                i.product.name.toLowerCase().includes(q) ||
                (i.product.category ?? "").toLowerCase().includes(q))
          );

          // Live preview of variant moves vs overlaps
          let previewMoved = 0;
          let previewMerged = 0;
          const previewStock = sourceItem.variants.reduce((s, v) => s + v.stock_qty, 0);
          if (targetItem) {
            const targetKeys = new Set(
              targetItem.variants.map(
                (v) => `${v.color.trim().toLowerCase()}||${v.size.trim().toLowerCase()}`
              )
            );
            for (const sv of sourceItem.variants) {
              const key = `${sv.color.trim().toLowerCase()}||${sv.size.trim().toLowerCase()}`;
              if (targetKeys.has(key)) previewMerged += 1;
              else previewMoved += 1;
            }
          }

          return (
            <div className="space-y-4">
              {/* Source banner */}
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 px-3.5 py-2.5 text-xs">
                <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                  {lang === "en"
                    ? "Duplicate product (will be removed after merge)"
                    : "Sản phẩm nguồn (sẽ xoá sau khi gộp)"}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-[14.5px] font-medium text-foreground">
                    {sourceItem.product.name}
                  </span>
                  <span className="tabular-nums text-[11.5px] text-muted">
                    {sourceItem.variants.length} SKU ·{" "}
                    {lang === "en" ? `Stock ${previewStock}` : `Tồn ${previewStock}`}
                    {mergeSourcePhotoCount != null
                      ? ` · ${mergeSourcePhotoCount} ${lang === "en" ? "photos" : "ảnh"}`
                      : ""}
                  </span>
                </div>
              </div>

              {/* Target product selector */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-subtle">
                  {lang === "en"
                    ? "Select target product to keep *"
                    : "Chọn sản phẩm đích muốn giữ lại *"}
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                    strokeWidth={1.75}
                  />
                  <Input
                    uiSize="sm"
                    value={mergeQuery}
                    onChange={(e) => setMergeQuery(e.target.value)}
                    placeholder={
                      lang === "en"
                        ? "Search target product..."
                        : "Tìm tên sản phẩm giữ lại..."
                    }
                    className="pl-8"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-border/85 bg-surface-subtle/30 p-1">
                  {candidates.length === 0 ? (
                    <p className="py-5 text-center text-xs text-muted">
                      {lang === "en"
                        ? "No matching product."
                        : "Không tìm thấy sản phẩm phù hợp."}
                    </p>
                  ) : (
                    candidates.map((cand) => {
                      const selected = cand.product.id === mergeTargetId;
                      const candStock = cand.variants.reduce((s, v) => s + v.stock_qty, 0);
                      return (
                        <button
                          key={cand.product.id}
                          type="button"
                          onClick={() => setMergeTargetId(cand.product.id)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                            selected
                              ? "bg-accent-soft text-accent font-medium ring-1 ring-accent/30"
                              : "text-foreground hover:bg-surface-hover"
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">
                              {cand.product.name}
                            </div>
                            <div className="truncate text-[11px] text-muted">
                              {cand.product.category ? `${cand.product.category} · ` : ""}
                              {cand.variants.length} SKU ·{" "}
                              {lang === "en" ? `Stock ${candStock}` : `Tồn ${candStock}`}
                            </div>
                          </div>
                          {selected && (
                            <Check className="h-4 w-4 shrink-0" strokeWidth={2} />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Impact preview */}
              {targetItem && (
                <div className="rounded-xl border border-border/85 bg-surface-subtle/50 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                    <span className="truncate line-through decoration-rose-500/70 text-muted">
                      {sourceItem.product.name}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />
                    <span className="truncate text-accent">{targetItem.product.name}</span>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[11.5px] text-subtle">
                    <li>
                      •{" "}
                      {lang === "en"
                        ? `${previewMoved} unique variant(s) will move directly.`
                        : `Chuyển thẳng ${previewMoved} biến thể chưa có sang sản phẩm đích.`}
                    </li>
                    <li>
                      •{" "}
                      {lang === "en"
                        ? `${previewMerged} matching (Color × Size) variant(s) will consolidate stock and history.`
                        : `Cộng dồn tồn kho & lịch sử cho ${previewMerged} biến thể trùng (Màu × Size).`}
                    </li>
                    <li>
                      •{" "}
                      {lang === "en"
                        ? `${previewStock} unit(s) in stock and ${mergeSourcePhotoCount ?? 0} photo(s) will be transferred.`
                        : `Chuyển toàn bộ ${previewStock} sản phẩm tồn kho và ${mergeSourcePhotoCount ?? 0} ảnh (giữ nguyên màu gắn ảnh).`}
                    </li>
                  </ul>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-border/80 pt-3.5">
                <button
                  type="button"
                  disabled={merging}
                  onClick={() => {
                    setMergeSourceId(null);
                    setMergeTargetId(null);
                  }}
                  className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
                >
                  {lang === "en" ? "Cancel" : "Huỷ"}
                </button>
                <button
                  type="button"
                  disabled={merging || targetItem == null}
                  onClick={() => void handleConfirmMerge()}
                  className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium disabled:opacity-50"
                >
                  <GitMerge className="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>
                    {merging
                      ? lang === "en"
                        ? "Merging..."
                        : "Đang gộp..."
                      : lang === "en"
                        ? "Merge into selected product"
                        : "Xác nhận gộp sản phẩm"}
                  </span>
                </button>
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
