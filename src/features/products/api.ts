import { invokeCommand } from "@/lib/tauri";

export interface Product {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  cover_image_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductVariant {
  id: number;
  product_id: number;
  sku_code: string | null;
  color: string;
  size: string;
  stock_qty: number;
  default_sale_price_vnd: number | null;
  last_unit_cost_vnd: number | null;
  image_path: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductWithVariants {
  product: Product;
  variants: ProductVariant[];
}

export interface CreateProductInput {
  name: string;
  category?: string | null;
  description?: string | null;
}

export interface CreateVariantInput {
  product_id: number;
  sku_code?: string | null;
  color?: string | null;
  size?: string | null;
  default_sale_price_vnd?: number | null;
  note?: string | null;
}

export interface UpdateVariantInput {
  sku_code?: string | null;
  color?: string | null;
  size?: string | null;
  default_sale_price_vnd?: number | null;
  note?: string | null;
}

export const listProducts = (search?: string) =>
  invokeCommand<ProductWithVariants[]>("list_products", { search });

export const createProduct = (input: CreateProductInput) =>
  invokeCommand<Product>("create_product", { input });

export const createVariant = (input: CreateVariantInput) =>
  invokeCommand<ProductVariant>("create_variant", { input });

export interface BulkUpdateSalePriceInput {
  variant_ids: number[];
  mode: "margin" | "markup" | "fixed";
  value: number;
  round_step_vnd?: number | null;
}

export const updateVariant = (id: number, input: UpdateVariantInput) =>
  invokeCommand<ProductVariant>("update_variant", { id, input });

export const bulkUpdateVariantPrices = (input: BulkUpdateSalePriceInput) =>
  invokeCommand<number>("bulk_update_variant_prices", { input });

export const deleteVariant = (id: number) =>
  invokeCommand<void>("delete_variant", { id });
