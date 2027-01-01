-- Store each product's full supplier/catalog color and size options,
-- distinct from which variants are currently imported or in stock.

ALTER TABLE products ADD COLUMN available_colors TEXT;
ALTER TABLE products ADD COLUMN available_sizes TEXT;

-- Backfill existing products from their current variants so catalog options start populated.
UPDATE products
SET available_colors = (
    SELECT GROUP_CONCAT(color, ', ')
    FROM (
        SELECT DISTINCT TRIM(color) AS color
        FROM product_variants pv
        WHERE pv.product_id = products.id AND TRIM(COALESCE(pv.color, '')) <> ''
        ORDER BY pv.id ASC
    )
)
WHERE available_colors IS NULL;

UPDATE products
SET available_sizes = (
    SELECT GROUP_CONCAT(size, ', ')
    FROM (
        SELECT DISTINCT TRIM(size) AS size
        FROM product_variants pv
        WHERE pv.product_id = products.id AND TRIM(COALESCE(pv.size, '')) <> ''
        ORDER BY pv.id ASC
    )
)
WHERE available_sizes IS NULL;
