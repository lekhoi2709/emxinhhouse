# Domain Glossary — emxinh.house

Core domain concepts used consistently across the codebase, SQLite schema, UI, and documentation.

| Domain Term | Technical Name | Description |
| --- | --- | --- |
| **Import Batch** | `import_batch` | A consolidated sourcing run from a platform (Taobao, 1688, or other). Can be split into **sub-batches** (`sub_batch`, e.g. `1-1`, `4-2`, `6-1`) when parcels arrive separately. |
| **Transit Tracking Code** | `tracking_code` | Carrier / consolidation tracking code for a transit parcel. One batch may have multiple tracking codes; 1688 shipments can include a weight-tier shipping breakdown. |
| **Shop Purchase Order** | `purchase_order` | A specific order placed with one seller/shop inside a batch, tracking shop order code, status, actual paid VND, FX conversion fee, vouchers, and domestic/transit shipping. |
| **Product (Style)** | `product` | A base clothing style or design (e.g. `Rose Muse Dress`, `Teddy Muse Jeans`) with optional category and cover photo. |
| **Variant (SKU)** | `product_variant` | The smallest inventory unit = **Product × Color × Size** (e.g. `Lacey Muse Top — White — Freesize`). Every stock movement links to a single variant. |
| **Base Exchange Rate** | `exchange_rate_base` | `(Paid VND − Payment Fee VND) / Net Order Total CNY` (excluding FX conversion fee). |
| **Effective Exchange Rate** | `exchange_rate_effective` | `Paid VND / Net Order Total CNY` (all-in effective VND per CNY). |
| **Original / Net Unit Cost** | `unit_cost_vnd_original` / `unit_cost_vnd_net` | Actual landed VND cost per unit after allocating exchange rate, domestic/transit shipping, payment fees, and (for net cost) vouchers/discounts. |
| **Stock Ledger** | `stock_movement` | Append-only audit log recording every inventory delta (`IMPORT`, `CANCEL_ORDER`, `SALE_OFFLINE`, `RETURN_CUSTOMER`, `SAMPLE_LIVE`, `STOCKTAKE_ADJUST`). |
| **Offline Retail Sale** | `sales_order` | An in-store retail transaction (`invoice_code`, e.g. `HD-0001`) that atomically deducts stock, links optional customer/promotion, and snapshots unit cost for accurate profit tracking. |
| **Customer** | `customer` | A saved boutique customer profile (name, phone, social handle, address, size/style notes) linked to sales orders to track order history and total spend. |
| **Promotion** | `promotion` | A reusable discount rule (percentage or fixed VND off, optional promo code and minimum order threshold) applied during retail checkout. |
| **Cashflow Entry** | `cashflow_entry` | A financial ledger record (income or expense) created manually or auto-derived from retail sales and purchase orders. |
| **Custom Formula** | `custom_formula` | A user-defined arithmetic expression (with named variables and helper functions) whose calculated result can be applied directly to SKU prices or order fees. |
| **Attachment** | `attachment` | An optional locally stored photo or receipt PDF linked to a product, batch, purchase order, or sales order inside `<data_root>/attachments/`. |
| **Data Root Folder** | `data_root` | The user-selected local folder containing `data/inventory.db`, `backups/`, `attachments/`, and `exports/`. |
