-- Stage 6 (Google Sheet parity + bulk ops):
-- 1. Sub-batch metadata & independent order/receive dates per transit tracking code (matches Sheet 2).
-- 2. Parcel dimensions & actual weight on purchase orders (matches 1688 Batch 2 comments).

ALTER TABLE batch_tracking_codes ADD COLUMN sub_batch TEXT;
ALTER TABLE batch_tracking_codes ADD COLUMN ordered_at TEXT;
ALTER TABLE batch_tracking_codes ADD COLUMN received_at TEXT;
ALTER TABLE batch_tracking_codes ADD COLUMN description TEXT;

ALTER TABLE purchase_orders ADD COLUMN dimensions_cm TEXT;
ALTER TABLE purchase_orders ADD COLUMN actual_weight_g INTEGER;
