import { useEffect, useRef, useState } from "react";
import { AlertCircle, Plus, Search, Tag, Trash2 } from "lucide-react";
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
  const { t } = useI18n();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<ProductWithVariants[]>([]);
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
      setItems(await listProducts(query));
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
    "rounded-lg border border-[#dbd4cc] bg-white px-3 py-1.5 text-sm text-[#1f1d1b] focus:border-[#9f3b49] focus:outline-none focus:ring-2 focus:ring-[#9f3b49]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee] dark:focus:border-[#e68a98]";

  const totalVariants = items.reduce((sum, x) => sum + x.variants.length, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
            {t.products.title}
          </h2>
          <p className="mt-1 text-sm text-[#6f6861] tabular-nums dark:text-[#9c948b]">
            {t.products.summary(items.length, totalVariants)}
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c847b]"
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
            className="rounded-lg border border-[#dbd4cc] bg-white px-3 py-1.5 text-sm font-medium text-[#3b3632] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:bg-[#1a1917] dark:text-[#d6d0c9] dark:hover:bg-[#24221f]"
          >
            {t.products.searchBtn}
          </button>
        </form>
      </header>

      <form
        onSubmit={handleCreateProduct}
        className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]"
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
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#9f3b49] px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-[#87303d] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          {t.products.addProduct}
        </button>
      </form>

      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      {loading ? (
        <p className="py-8 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.products.loading}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#e7e2dc] bg-white p-8 text-center text-sm text-[#6f6861] dark:border-[#2b2825] dark:bg-[#1a1917] dark:text-[#9c948b]">
          {t.products.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(({ product, variants }) => (
            <section
              key={product.id}
              className="rounded-xl border border-[#e7e2dc] bg-white p-4 dark:border-[#2b2825] dark:bg-[#1a1917]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                      {product.name}
                    </h3>
                    {product.category && (
                      <p className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                        {product.category}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAddingForProduct(
                      addingForProduct === product.id ? null : product.id
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dbd4cc] px-2.5 py-1 text-xs font-medium text-[#4a4540] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {t.products.addVariant}
                </button>
              </div>

              {addingForProduct === product.id && (
                <form
                  onSubmit={(e) => handleAddVariant(e, product.id)}
                  className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[#f7f4f0] p-3 dark:bg-[#22201d]"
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
                    className="rounded-lg bg-[#9f3b49] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#87303d] disabled:opacity-50"
                  >
                    {t.products.saveSku}
                  </button>
                </form>
              )}

              {variants.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#ece7e1] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                        <th className="py-1.5 pr-3 font-medium">{t.products.colColor}</th>
                        <th className="py-1.5 pr-3 font-medium">{t.products.colSize}</th>
                        <th className="py-1.5 pr-3 text-right font-medium">{t.products.colStock}</th>
                        <th className="py-1.5 pr-3 text-right font-medium">{t.products.colLastCost}</th>
                        <th className="py-1.5 pr-3 text-right font-medium">{t.products.colDefaultPrice}</th>
                        <th className="py-1.5 w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                      {variants.map((v) => (
                        <tr key={v.id}>
                          <td className="py-2 pr-3 text-[#1f1d1b] dark:text-[#f5f2ee]">
                            {v.color || "—"}
                          </td>
                          <td className="py-2 pr-3 text-[#4a4540] dark:text-[#b5aea6]">
                            {v.size}
                          </td>
                          <td className="py-2 pr-3 text-right font-medium tabular-nums">
                            {v.stock_qty}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                            {formatVnd(v.last_unit_cost_vnd)}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {formatVnd(v.default_sale_price_vnd)}
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteVariant(v.id)}
                              disabled={busy}
                              className="rounded p-1 text-[#8c847b] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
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
          ))}
        </div>
      )}
    </div>
  );
}
