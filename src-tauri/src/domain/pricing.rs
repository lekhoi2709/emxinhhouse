//! Pure integer pricing and cost-allocation formulas for import batches and purchase orders.
//!
//! Conventions:
//! - VND amounts are whole đồng (`i64`).
//! - CNY amounts are fen (`i64`, 1 CNY = 100 fen).
//! - Weight is grams (`i64`).
//! - Percentages are basis points (`i64`, 10_000 = 100.00%).
//! - Intermediate multiplications use `i128` to prevent overflow.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderPricingSummary {
    /// Total item price before discounts (fen).
    pub items_gross_cny_fen: i64,
    /// Total item price after item-level discounts (fen).
    pub items_discounted_cny_fen: i64,
    /// Sum of order-level vouchers / shipping discounts (fen).
    pub total_discount_cny_fen: i64,
    /// Net order total in CNY excluding payment fee:
    /// `items_gross - total_discount + domestic_shipping + transit_shipping`
    pub net_order_cny_fen: i64,
    /// VND paid excluding payment fee (`paid_vnd - payment_fee_vnd`).
    pub net_paid_vnd: i64,
    /// Total VND cost including separately paid transit shipping (`paid_vnd + transit_shipping_vnd`).
    pub total_cost_vnd: i64,
    /// Exchange rate excluding conversion fee (VND per 1 CNY, rounded half-up).
    pub exchange_rate_base_vnd: i64,
    /// Effective exchange rate on total paid VND (VND per 1 CNY, rounded half-up).
    pub exchange_rate_effective_vnd: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeightAllocation {
    pub order_id: i64,
    pub weight_g: i64,
    pub weight_share_bps: i64,
    pub transit_shipping_cny_fen: i64,
    pub transit_shipping_vnd: i64,
}

#[derive(Debug, Clone)]
pub struct ItemCostInput {
    pub item_id: i64,
    pub qty: i64,
    pub unit_price_cny_fen: i64,
    pub unit_discounted_cny_fen: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ItemCostAllocation {
    pub item_id: i64,
    /// Total allocated original cost for the line (VND).
    pub allocated_cost_vnd_original: i64,
    /// Total allocated net (after discount) cost for the line (VND).
    pub allocated_cost_vnd_net: i64,
    /// Per-unit original cost (VND, rounded half-up).
    pub unit_cost_vnd_original: i64,
    /// Per-unit net cost (VND, rounded half-up).
    pub unit_cost_vnd_net: i64,
}

/// Integer division rounded half-up (away from zero for positive values).
pub fn div_round_half_up(numerator: i128, denominator: i128) -> i64 {
    if denominator == 0 {
        return 0;
    }
    let sign = if (numerator < 0) ^ (denominator < 0) {
        -1_i128
    } else {
        1_i128
    };
    let abs_num = numerator.abs();
    let abs_den = denominator.abs();
    ((abs_num + abs_den / 2) / abs_den * sign) as i64
}

/// Largest-remainder allocation ensuring the returned shares sum **exactly** to `total`.
/// Each entry in `weights` is `(id, weight)`.
pub fn allocate_proportional(total: i64, weights: &[(i64, i64)]) -> Vec<(i64, i64)> {
    if weights.is_empty() {
        return Vec::new();
    }

    let weight_sum: i128 = weights.iter().map(|(_, w)| (*w).max(0) as i128).sum();
    if weight_sum == 0 || total == 0 {
        return weights.iter().map(|(id, _)| (*id, 0)).collect();
    }

    let total_i128 = total as i128;
    let mut base: Vec<(i64, i64, i128)> = Vec::with_capacity(weights.len());
    let mut allocated_sum: i64 = 0;

    for (id, w) in weights {
        let w_i128 = (*w).max(0) as i128;
        let scaled = total_i128 * w_i128;
        let share = (scaled / weight_sum) as i64;
        let rem = scaled % weight_sum;
        allocated_sum += share;
        base.push((*id, share, rem));
    }

    let mut remainder = total - allocated_sum;
    if remainder != 0 {
        let step = if remainder > 0 { 1 } else { -1 };
        let mut order: Vec<usize> = (0..base.len()).collect();
        order.sort_by(|&a, &b| base[b].2.abs().cmp(&base[a].2.abs()));

        for idx in order {
            if remainder == 0 {
                break;
            }
            base[idx].1 += step;
            remainder -= step;
        }
    }

    base.into_iter().map(|(id, share, _)| (id, share)).collect()
}

#[allow(clippy::too_many_arguments)]
pub fn compute_order_pricing(
    paid_vnd: i64,
    payment_fee_vnd: i64,
    items_gross_cny_fen: i64,
    items_discounted_cny_fen: i64,
    total_discount_cny_fen: i64,
    domestic_shipping_cny_fen: i64,
    transit_shipping_cny_fen: i64,
    transit_shipping_vnd: i64,
) -> OrderPricingSummary {
    let net_order_cny_fen =
        items_gross_cny_fen - total_discount_cny_fen + domestic_shipping_cny_fen + transit_shipping_cny_fen;
    let net_paid_vnd = paid_vnd - payment_fee_vnd;
    let total_cost_vnd = paid_vnd + transit_shipping_vnd;

    let (exchange_rate_base_vnd, exchange_rate_effective_vnd) = if net_order_cny_fen > 0 {
        let denom = net_order_cny_fen as i128;
        (
            div_round_half_up(net_paid_vnd as i128 * 100, denom),
            div_round_half_up(total_cost_vnd as i128 * 100, denom),
        )
    } else {
        (0, 0)
    };

    OrderPricingSummary {
        items_gross_cny_fen,
        items_discounted_cny_fen,
        total_discount_cny_fen,
        net_order_cny_fen,
        net_paid_vnd,
        total_cost_vnd,
        exchange_rate_base_vnd,
        exchange_rate_effective_vnd,
    }
}

/// Allocates a tracking package's transit shipping (CNY & VND) across its linked orders by weight.
pub fn allocate_weight_shipping(
    total_shipping_cny_fen: i64,
    total_shipping_vnd: i64,
    order_weights: &[(i64, i64)],
) -> Vec<WeightAllocation> {
    let bps_shares = allocate_proportional(10_000, order_weights);
    let cny_shares = allocate_proportional(total_shipping_cny_fen, order_weights);
    let vnd_shares = allocate_proportional(total_shipping_vnd, order_weights);

    order_weights
        .iter()
        .enumerate()
        .map(|(i, (order_id, weight_g))| WeightAllocation {
            order_id: *order_id,
            weight_g: *weight_g,
            weight_share_bps: bps_shares[i].1,
            transit_shipping_cny_fen: cny_shares[i].1,
            transit_shipping_vnd: vnd_shares[i].1,
        })
        .collect()
}

/// Allocates total order cost (VND) across individual SKU lines.
///
/// - `allocated_cost_vnd_net` sums exactly to `total_cost_vnd`, weighted by line discounted CNY
///   (falling back to original CNY, or quantity if prices are zero).
/// - `allocated_cost_vnd_original` converts line original CNY using `exchange_rate_effective_vnd`.
pub fn allocate_item_costs(
    total_cost_vnd: i64,
    exchange_rate_effective_vnd: i64,
    items: &[ItemCostInput],
) -> Vec<ItemCostAllocation> {
    if items.is_empty() {
        return Vec::new();
    }

    let weights: Vec<(i64, i64)> = items
        .iter()
        .map(|it| {
            let line_disc = it.unit_discounted_cny_fen.saturating_mul(it.qty);
            let line_orig = it.unit_price_cny_fen.saturating_mul(it.qty);
            let w = if line_disc > 0 {
                line_disc
            } else if line_orig > 0 {
                line_orig
            } else {
                it.qty.max(1)
            };
            (it.item_id, w)
        })
        .collect();

    let net_shares = allocate_proportional(total_cost_vnd, &weights);

    items
        .iter()
        .enumerate()
        .map(|(i, it)| {
            let net_total = net_shares[i].1;
            let orig_cny_fen = it.unit_price_cny_fen.saturating_mul(it.qty);
            let orig_total = if orig_cny_fen > 0 && exchange_rate_effective_vnd > 0 {
                div_round_half_up(orig_cny_fen as i128 * exchange_rate_effective_vnd as i128, 100)
            } else {
                net_total
            };

            let qty = it.qty.max(1) as i128;
            ItemCostAllocation {
                item_id: it.item_id,
                allocated_cost_vnd_original: orig_total,
                allocated_cost_vnd_net: net_total,
                unit_cost_vnd_original: div_round_half_up(orig_total as i128, qty),
                unit_cost_vnd_net: div_round_half_up(net_total as i128, qty),
            }
        })
        .collect()
}
