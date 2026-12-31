import { invokeCommand } from "@/lib/tauri";

export type PromotionDiscountType = "percent" | "fixed_vnd";

export interface Promotion {
  id: number;
  name: string;
  code: string | null;
  discount_type: PromotionDiscountType;
  discount_value: number;
  min_order_vnd: number;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  note: string | null;
  usage_count: number;
  created_at: string;
  updated_at: string;
}

export interface SavePromotionInput {
  name: string;
  code?: string | null;
  discount_type: PromotionDiscountType;
  discount_value: number;
  min_order_vnd?: number | null;
  active?: boolean | null;
  starts_at?: string | null;
  ends_at?: string | null;
  note?: string | null;
}

export const listPromotions = (activeOnly = false) =>
  invokeCommand<Promotion[]>("list_promotions", { activeOnly });

export const createPromotion = (input: SavePromotionInput) =>
  invokeCommand<Promotion>("create_promotion", { input });

export const updatePromotion = (id: number, input: SavePromotionInput) =>
  invokeCommand<Promotion>("update_promotion", { id, input });

export const togglePromotion = (id: number, active: boolean) =>
  invokeCommand<Promotion>("toggle_promotion", { id, active });

export const deletePromotion = (id: number) =>
  invokeCommand<void>("delete_promotion", { id });

export function computePromotionDiscount(
  promo: Promotion | null | undefined,
  subtotalVnd: number
): number {
  if (!promo || !promo.active || subtotalVnd < promo.min_order_vnd || subtotalVnd <= 0) {
    return 0;
  }
  const raw =
    promo.discount_type === "percent"
      ? Math.floor((subtotalVnd * promo.discount_value) / 100)
      : promo.discount_value;
  return Math.max(0, Math.min(subtotalVnd, raw));
}
