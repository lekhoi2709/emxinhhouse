# Từ điển thuật ngữ domain — Em Xinh House

Tài liệu định nghĩa các khái niệm cốt lõi dùng thống nhất trong code, database, UI và tài liệu dự án.

| Thuật ngữ (Tiếng Việt) | Tên kỹ thuật | Mô tả |
| --- | --- | --- |
| **Đợt hàng (Batch)** | `import_batch` | Một lần đặt/nhập hàng gom từ nền tảng (Taobao, 1688, ...). Có thể tách thành **đợt con** (`sub_batch`, vd: `1-1`, `4-2`, `6-1`) khi các kiện về khác nhau. |
| **Mã tổng trung chuyển** | `tracking_code` | Mã vận đơn của đơn vị vận chuyển / gom hàng trung chuyển. Một đợt có thể có nhiều mã tracking; với đơn 1688 có thể kèm bảng tính ship theo cân nặng. |
| **Đơn hàng shop** | `purchase_order` | Một đơn đặt mua cụ thể từ 1 shop trên Taobao/1688 nằm trong một đợt hàng, có mã đơn shop, tiền VND thực trả, phí chuyển đổi ngoại tệ, voucher và phí ship. |
| **Sản phẩm (Mẫu)** | `product` | Thiết kế/mẫu quần áo chung (vd: `Đầm Rose Muse Dress`, `Quần Teddy Muse Jeans`). |
| **Biến thể (SKU)** | `product_variant` | Đơn vị quản lý tồn kho nhỏ nhất = **Sản phẩm × Màu × Size** (vd: `Lacey Muse Top — Trắng — Freesize`). Mỗi dòng nhập/xuất gắn vào đúng 1 biến thể. |
| **Tỷ giá không gồm phí CĐ** | `exchange_rate_base` | `(Tiền thanh toán VND − Phí thanh toán VND) / Tổng đơn CNY`. |
| **Tỷ giá thực trả** | `exchange_rate_effective` | `Tiền thanh toán VND / Tổng đơn CNY`. |
| **Giá vốn gốc / sau giảm** | `unit_cost_vnd_original` / `unit_cost_vnd_net` | Chi phí quy đổi VND thực tế của 1 sản phẩm sau khi phân bổ tỷ giá, ship nội địa, ship trung chuyển, phí thanh toán và (với giá vốn sau giảm) trừ voucher/giảm giá. |
| **Sổ cái biến động kho** | `stock_movement` | Bản ghi bất biến ghi lại mọi lần tăng/giảm tồn kho (`IMPORT`, `CANCEL_ORDER`, `SALE_OFFLINE`, và mở rộng sau này). |
| **Phiếu bán lẻ offline** | `sales_order` | Giao dịch xuất kho bán lẻ trực tiếp tại shop, lưu snapshot giá vốn tại thời điểm bán để tính doanh thu & lợi nhuận chính xác. |
| **Thư mục dữ liệu chính** | `data_root` | Thư mục trên máy tính do người dùng chọn, chứa `data/inventory.db`, `backups/`, `attachments/`, `exports/`. |
