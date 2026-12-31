import { useEffect, useRef, useState } from "react";
import { AlertCircle, ImageIcon, Plus, Search, Tag, Trash2 } from "lucide-react";
import { AttachmentGallery } from "@/components/ui/AttachmentGallery";
import { readRelativeImageDataUrl } from "@/features/attachments/api";
import { useI18n } from "@/lib/i18n";
import { extractErrorMessage, formatVnd, parseVnd } from "@/lib/format";
import {
  ProductWithVariants,
  createProduct,
  createVariant,
  deleteVariant,
  listProducts,
} from "./api";

export function ProductsView() {
  const { t, lang } = useI18n();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<ProductWithVariants[]>([]);
  const [covers, setCovers] = useState<Record<number, string>>({});
  const [openGalleryId, setOpenGalleryId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");

  const [addingForProduct, setAddingForProduct] = useState<number | null>(null);
  const [vColor, setVColor] = useState("");
  const [vSize, setVSize] = useState("Freesize");
  const [vSalePrice, setVSalePrice] = useState("");

  async function refresh(query = search) {
    setLoading(true);
    setError(null);
    try {
      const list = await listProducts(query);
      setItems(list);
      const coverEntries = await Promise.all(
        list
          .filter((x) => Boolean(x.product.cover_image_path))
          .map(async (x) => {
            try {
              const url = await readRelativeImageDataUrl(x.product.cover_image_path!);
              return [x.product.id, url] as const;
            } catch {
              return null;
            }
          })
      );
      const nextCovers: Record<number, string> = {};
      for (const e of coverEntries) {
        if (e) nextCovers[e[0]] = e[1];
      }
      setCovers(nextCovers);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh("");
  }, []);

  useEffect(() => {
    const onSearch = () => searchRef.current?.focus();
    const onNew = () => nameRef.current?.focus();
    window.addEventListener("emxinh:search", onSearch);
    window.addEventListener("emxinh:new", onNew);
    return () => {
      window.removeEventListener("emxinh:search", onSearch);
      window.removeEventListener("emxinh:new", onNew);
    };
  }, []);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    await refresh(search);
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      setError(t.products.newNameErr);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createProduct({
        name: newName.trim(),
        category: newCategory.trim() || null,
      });
      setNewName("");
      setNewCategory("");
      await refresh(search);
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
      setAddingForProduct(null);
      setVColor("");
      setVSize("Freesize");
      setVSalePrice("");
      await refresh(search);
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
      await refresh(search);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "h-9 rounded-md border border-border-strong bg-surface px-3 text-xs text-foreground outline-none focus:border-accent";

  const totalVariants = items.reduce((sum, x) => sum + x.variants.length, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.products.title}
          </h2>
          <p className="mt-1 text-sm text-muted tabular-nums">
            {t.products.summary(items.length, totalVariants)}
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              strokeWidth={1.75}
            />
            <input
              ref={searchRef}
              className={`${inputClass} w-56 pl-8`}
              placeholder={t.products.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-9 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
          >
            {t.products.searchBtn}
          </button>
        </form>
      </header>

      <form
        onSubmit={handleCreateProduct}
        className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-surface p-3.5"
      >
        <input
          ref={nameRef}
          className={`${inputClass} min-w-[220px] flex-1`}
          placeholder={t.products.newNamePlaceholder}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <input
          className={`${inputClass} w-44`}
          placeholder={t.products.newCategoryPlaceholder}
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
        />
        <button
          type="submit"
          disabled={busy}
          className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          {t.products.addProduct}
        </button>
      </form>

      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      {loading ? (
        <p className="py-8 text-sm text-muted">
          {t.products.loading}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
          {t.products.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(({ product, variants }) => {
            const coverUrl = covers[product.id];
            const galleryOpen = openGalleryId === product.id;
            return (
              <section
                key={product.id}
                className="rounded-lg border border-border bg-surface p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {coverUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenGalleryId(galleryOpen ? null : product.id)
                        }
                        className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-border bg-surface-subtle"
                        title={lang === "en" ? "Manage photos" : "Quản lý ảnh"}
                      >
                        <img
                          src={coverUrl}
                          alt={product.name}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ) : (
                      <Tag className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
                    )}
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {product.name}
                      </h3>
                      {product.category && (
                        <p className="text-xs text-muted">
                          {product.category}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGalleryId(galleryOpen ? null : product.id)
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                    >
                      <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {lang === "en" ? "Photos" : "Ảnh SP"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAddingForProduct(
                          addingForProduct === product.id ? null : product.id
                        )
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t.products.addVariant}
                    </button>
                  </div>
                </div>

                {galleryOpen && (
                  <div className="mt-3 rounded-md border border-border bg-surface-subtle/60 p-3">
                    <AttachmentGallery
                      entityType="product"
                      entityId={product.id}
                      title={lang === "en" ? "Product photos (optional)" : "Ảnh sản phẩm (không bắt buộc)"}
                      onChanged={() => void refresh(search)}
                    />
                  </div>
                )}

                {addingForProduct === product.id && (
                  <form
                    onSubmit={(e) => handleAddVariant(e, product.id)}
                    className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-subtle p-3"
                  >
                    <input
                      className={`${inputClass} w-36`}
                      placeholder={t.products.colorPlaceholder}
                      value={vColor}
                      onChange={(e) => setVColor(e.target.value)}
                    />
                    <input
                      className={`${inputClass} w-28`}
                      placeholder={t.products.sizePlaceholder}
                      value={vSize}
                      onChange={(e) => setVSize(e.target.value)}
                    />
                    <input
                      className={`${inputClass} w-40 tabular-nums`}
                      placeholder={t.products.salePricePlaceholder}
                      value={vSalePrice}
                      onChange={(e) => setVSalePrice(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-accent inline-flex h-9 items-center rounded-md px-3.5 text-xs font-medium disabled:opacity-50"
                    >
                      {t.products.saveSku}
                    </button>
                  </form>
                )}

                {variants.length > 0 && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted">
                          <th className="py-1.5 pr-3 font-medium">{t.products.colColor}</th>
                          <th className="py-1.5 pr-3 font-medium">{t.products.colSize}</th>
                          <th className="py-1.5 pr-3 text-right font-medium">{t.products.colStock}</th>
                          <th className="py-1.5 pr-3 text-right font-medium">{t.products.colLastCost}</th>
                          <th className="py-1.5 pr-3 text-right font-medium">{t.products.colDefaultPrice}</th>
                          <th className="py-1.5 w-8" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {variants.map((v) => (
                          <tr key={v.id}>
                            <td className="whitespace-nowrap py-2 pr-3 text-foreground">
                              {v.color || "—"}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-subtle">
                              {v.size}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-right font-medium tabular-nums">
                              {v.stock_qty}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-muted">
                              {formatVnd(v.last_unit_cost_vnd)}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">
                              {formatVnd(v.default_sale_price_vnd)}
                            </td>
                            <td className="whitespace-nowrap py-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteVariant(v.id)}
                                disabled={busy}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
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
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
