# Kiến trúc tổng thể Em Xinh House

Ngày cập nhật: 31/12/2026.

Trạng thái: **đã phê duyệt hướng kiến trúc** (chưa triển khai code theo kiến trúc mới).

> Lưu ý: Tài liệu này thay thế hoàn toàn kiến trúc cũ trong repository. Code/cấu hình cũ trong repo (nếu có) không còn là tham chiếu cho thiết kế mới.

## 1. Mục tiêu và nguyên tắc thiết kế

Xây dựng ứng dụng desktop **quản lý kho hàng (nhập/xuất)** chạy **hoàn toàn local** cho shop kinh doanh cá nhân tại gia:
- **Zero-setup:** Mở app là backend và database tự khởi động cùng app, không cần cài server hay Docker.
- **Dữ liệu thuộc về máy tính người dùng:** Toàn bộ database, file đính kèm (ảnh sản phẩm, bill thanh toán, ảnh hàng lỗi), bản backup và file xuất ra nằm gọn trong **1 thư mục dữ liệu do người dùng chọn** trên máy tính.
- **Hỗ trợ đa nền tảng:** Đóng gói dùng chung cho cả **macOS** và **Windows** từ một codebase duy nhất.
- **Sẵn sàng mở rộng:** Thiết kế sạch để sau này có thể mở rộng kết nối điện thoại (qua mạng Wi-Fi nội bộ hoặc Tauri v2 Mobile) và các hình thức xuất kho khác mà không phải viết lại lõi nghiệp vụ.

## 2. Phạm vi đã chốt

### Trong phạm vi (MVP)
- **Nhập hàng theo đợt (Taobao, 1688, nền tảng khác):**
  - Quản lý `Đợt hàng` (có thể tách đợt con như `1-1`, `4-2`, `6-1`), `Mã tổng trung chuyển` (một hoặc nhiều mã tracking), ngày/giờ đặt – nhận (tự tính thời gian chờ), mô tả.
  - Quản lý `Đơn hàng của từng shop` trong đợt: mã đơn shop, tên shop, trạng thái (`Đã đặt`, `Đang trung chuyển`, `Đã nhận`, `Đã hủy`), tổng tiền VND thực trả, phí thanh toán / chuyển đổi ngoại tệ, danh sách voucher/giảm giá (cộng tự động), ship nội địa, ship trung chuyển.
  - Hỗ trợ **phân bổ phí ship trung chuyển theo tỷ lệ cân nặng** (ví dụ đơn 1688 có bảng kg đầu / kg thêm / thuế & chi phí khác).
  - Tách chi tiết từng `Sản phẩm × Màu × Size` (SKU) thay vì gộp chung/merge ô; tự động suy **tỷ giá thực tế** (không gồm phí chuyển đổi và trên tiền thực trả) và tính **giá vốn gốc / giá vốn sau giảm** cho từng sản phẩm.
  - Ghi chú chất lượng / người bán (lỗi rách, vết bẩn, tặng voucher...).
- **Tồn kho & biến động kho:** Tự động tăng tồn khi đơn chuyển sang `Đã nhận`, tách rõ hàng khả dụng / hàng lỗi / đơn hủy.
- **Xuất kho (MVP):** Tập trung vào **bán lẻ offline tại shop** (chọn SKU, số lượng, giá bán thực tế, tự trừ tồn kho và tính doanh thu / lợi nhuận dựa trên giá vốn thực).
- **Import / Export Excel & Google Sheet (`.xlsx`):**
  - Đọc file `.xlsx` (Excel hoặc Google Sheet tải về), có màn hình **xem trước & đối chiếu (Preview & Mapping)** trước khi ghi vào DB để xử lý các đặc thù của file cũ (merge ô, nhiều biến thể gộp 1 dòng, comment tay, bảng cân nặng).
  - Hỗ trợ xuất ngược ra file `.xlsx` / file mẫu chuẩn.
- **Quản lý file & sao lưu local:** Chọn/đổi thư mục dữ liệu, lưu ảnh đính kèm theo đợt/đơn/sản phẩm, tự động backup file database định kỳ.

### Ngoài phạm vi (chưa làm ở MVP)
- Lưu trữ/đồng bộ online hoặc tích hợp API sàn (Shopee, TikTok Shop).
- Các phương thức xuất kho khác ngoài bán lẻ offline (đổi trả, hàng mẫu/live, điều chỉnh kiểm kê nâng cao) — vẫn chừa sẵn cấu trúc dữ liệu để mở rộng.
- Ứng dụng mobile độc lập, đa chi nhánh, phân quyền nhiều người dùng.

## 3. Kiến trúc tổng thể: Local-first Modular Monolith

Không sử dụng microservices vì app được đóng gói và chạy local trên 1 máy tính cá nhân. Thay vào đó dùng **Modular Monolith** trong một binary Tauri duy nhất: vừa nhẹ, dễ đóng gói, giữ transaction ACID trọn vẹn với SQLite, vừa tách module nghiệp vụ rõ ràng để dễ bảo trì và mở rộng về sau.

```mermaid
flowchart TB
    subgraph App["Ứng dụng Desktop Em Xinh House (Tauri v2)"]
        UI["Frontend: React + TypeScript + TailwindCSS"]
        IPC["Tauri Commands (IPC)"]
        subgraph Core["Backend Rust (Modular Monolith)"]
            Batches["batches"]
            PO["purchase_orders"]
            Products["products (SKU)"]
            Inventory["inventory"]
            Sales["sales (offline)"]
            Imports["imports (xlsx)"]
            Storage["storage & backup"]
            Repo["Repository Layer (sqlx)"]
        end
    end

    UI <--> IPC
    IPC <--> Core
    Repo <--> DB[("SQLite: data/inventory.db")]
    Storage <--> FS["Thư mục dữ liệu local\n(attachments/, backups/, exports/)"]
    LAN["Tùy chọn mở rộng sau:\nHTTP Server LAN (axum) cho điện thoại"] -.-> Core
```

### Tech Stack
| Thành phần | Lựa chọn | Lý do |
| --- | --- | --- |
| Desktop Shell | **Tauri v2** | Nhẹ (~10–20 MB), hỗ trợ chính thức macOS & Windows, mở sẵn đường lên iOS/Android nếu cần sau này |
| Backend (nhúng sẵn) | **Rust** | An toàn, nhanh, đóng gói gọn 1 binary, quản lý file và tính toán tiền chính xác |
| Frontend | **React + TypeScript + TailwindCSS** | Hệ sinh thái phong phú, dễ xây bảng dữ liệu nhập/xuất mượt mà và UI gọn gàng |
| Database | **SQLite** (qua `sqlx`) | Zero-setup, 1 file duy nhất dễ backup/di chuyển, tốc độ local rất nhanh. Tách tầng Repository để có thể đổi sang PostgreSQL nếu sau này mở rộng multi-user/cloud |
| Đọc/Ghi Excel | `calamine` (đọc `.xlsx`), `rust_xlsxwriter` (xuất `.xlsx`) | Xử lý trực tiếp trong Rust, nhanh và không phụ thuộc phần mềm Excel bên ngoài |
| Lưu file | Local Filesystem | Lưu trong thư mục do người dùng chỉ định |

## 4. Tổ chức thư mục dữ liệu trên máy tính

Ứng dụng lưu cấu hình nhỏ (đường dẫn thư mục dữ liệu đang chọn) trong app config của hệ điều hành. Toàn bộ dữ liệu nghiệp vụ nằm trong thư mục do người dùng chọn (ví dụ `~/EmXinhHouse/` hoặc `D:\EmXinhHouse\`):

```text
EmXinhHouse/
├── data/
│   └── inventory.db         # Database SQLite chính
├── backups/                 # Tự động backup inventory.db (theo ngày & trước khi import lớn)
├── attachments/
│   ├── batches/             # Bill / chứng từ theo đợt hàng
│   ├── orders/              # Ảnh chụp đơn hàng, lỗi hàng theo đơn shop
│   └── products/            # Ảnh sản phẩm / mẫu
└── exports/                 # File Excel (.xlsx) / CSV xuất ra
```

Lợi ích: khi muốn sao lưu sang USB, ổ cứng ngoài hoặc Google Drive cá nhân, chủ shop chỉ cần copy đúng thư mục này.

## 5. Phân chia Module Backend (Rust)

| Module | Trách nhiệm chính |
| --- | --- |
| `batches` | Đợt nhập hàng, đợt con, mã tổng trung chuyển, thời gian đặt/nhận & tự tính thời gian chờ |
| `purchase_orders` | Đơn hàng theo shop, trạng thái đơn, voucher/giảm giá, phí chuyển đổi, tính tỷ giá thực & phân bổ phí ship (cân nặng hoặc nhập tay) |
| `products` | Sản phẩm gốc, biến thể SKU (màu, size), giá vốn tham chiếu & ghi chú |
| `inventory` | Tồn kho hiện tại theo SKU và sổ cái biến động (`stock_movements`) |
| `sales` | Phiếu bán lẻ offline tại shop, trừ tồn kho trong cùng transaction, tính doanh thu & lợi nhuận theo giá vốn thực |
| `imports` | Đọc file `.xlsx` (Excel / Google Sheet tải về), chuẩn hóa dữ liệu tạm, phát hiện dòng merge/đa biến thể, preview & xác nhận import vào DB |
| `storage` | Quản lý thư mục dữ liệu local, lưu/mở file đính kèm, auto-backup và khôi phục file `.db` |

## 6. Thiết kế mô hình dữ liệu cốt lõi (SQLite)

### Nhóm bảng chính
1. **`import_batches`** — Đợt hàng nhập (`code`, `sub_batch`, `platform`, `ordered_at`, `received_at`, `description`).
2. **`batch_tracking_codes`** — Các mã tổng trung chuyển của một đợt (1–N), hỗ trợ nhiều kiện trung chuyển và thông tin bảng cân nặng tổng (`first_kg_fee`, `extra_kg_fee`, `other_tax_cny`, `total_weight_kg`, `total_shipping_cny`, `total_shipping_vnd`).
3. **`purchase_orders`** — Đơn hàng của 1 shop (`batch_id`, `tracking_code_id`, `shop_order_code`, `shop_name`, `status`, `paid_vnd`, `payment_fee_vnd`, `domestic_shipping_cny`, `transit_shipping_cny`, `weight_kg`, `weight_share_pct`, `seller_note`).
4. **`order_discounts`** — Danh sách giảm giá / voucher / giảm ship của 1 đơn (`type`, `amount_cny`, `note`) — thay thế việc gõ công thức cộng tay `=14.4+2.09`.
5. **`products` & `product_variants` (SKU)** — Thông tin sản phẩm mẫu và từng biến thể (`color`, `size`, `sku_code`, `stock_qty`, `default_sale_price_vnd`, `image_path`).
6. **`purchase_order_items`** — Từng dòng SKU trong đơn shop (`order_id`, `variant_id`, `qty`, `unit_price_cny`, `unit_discounted_cny`, `allocated_cost_vnd_original`, `allocated_cost_vnd_net`, `item_status`, `quality_note`).
7. **`stock_movements`** — Sổ cái nhập/xuất kho (`variant_id`, `movement_type`, `reason`, `qty_delta`, `unit_cost_vnd`, `ref_type`, `ref_id`, `created_at`).
   - MVP dùng `reason`: `IMPORT`, `CANCEL_ORDER`, `SALE_OFFLINE`.
   - Sẵn sàng mở rộng sau: `RETURN_CUSTOMER`, `SAMPLE_LIVE`, `DAMAGED`, `STOCKTAKE_ADJUST`.
8. **`sales_orders` & `sales_order_items`** — Phiếu bán lẻ offline tại shop (`sold_at`, `total_vnd`, `note`, từng dòng `variant_id`, `qty`, `unit_sale_price_vnd`, `unit_cost_vnd_snapshot`).
9. **`import_logs` & `attachments`** — Theo dõi các lần import Excel (chống import trùng) và metadata file đính kèm trong thư mục `attachments/`.

### Quy tắc tính toán tiền & giá vốn
- **Không dùng số thực (`f32`/`f64`)** để lưu/cộng tiền tệ. Dùng số nguyên nhỏ nhất (VND là integer đồng, CNY là integer đơn vị `fen` = ×100 hoặc kiểu `Decimal` trong Rust) và chốt rõ quy tắc làm tròn.
- **Tỷ giá thực của đơn shop:**
  - `exchange_rate_base` = `(paid_vnd - payment_fee_vnd) / net_order_total_cny` (không gồm phí chuyển đổi).
  - `exchange_rate_effective` = `paid_vnd / net_order_total_cny` (trên tiền thực trả).
- **Phân bổ phí ship trung chuyển theo cân nặng** (ví dụ đơn 1688): tổng % phân bổ và tổng tiền VND/CNY sau làm tròn phải khớp đúng với tổng kiện, không mất/thừa phần dư.
- **Giá vốn mỗi SKU:** được chốt từ chi phí thực phân bổ (gồm giá gốc/giá sau giảm, voucher, ship nội địa, ship trung chuyển, phí thanh toán).
- **Giao dịch nguyên tử (Transaction):** khi xác nhận đơn `Đã nhận` hoặc tạo phiếu `Bán lẻ offline`, cập nhật trạng thái đơn, `product_variants.stock_qty` và ghi `stock_movements` trong **cùng 1 SQLite transaction**.

## 7. Hướng mở rộng trong tương lai

1. **Dùng điện thoại trong mạng Wi-Fi nhà (LAN):** Bổ sung chế độ tùy chọn chạy HTTP server (`axum`) nhúng sẵn trong Tauri, hiển thị mã QR trên máy tính để điện thoại quét và thao tác kiểm kho / bán hàng dùng chung database local.
2. **Tauri v2 Mobile (iOS/Android):** Tái sử dụng codebase React + Rust khi cần app di động độc lập.
3. **Đổi sang PostgreSQL / Cloud:** Nhờ tách tầng `Repository`, nếu sau này cần nhiều máy/nhân viên ghi dữ liệu đồng thời qua mạng thì chuyển adapter DB mà không cần viết lại module nghiệp vụ.
4. **Mở rộng nghiệp vụ xuất kho:** Đổi trả hàng, hàng mẫu/live, điều chỉnh kiểm kê tận dụng ngay bảng `stock_movements`.

Kế hoạch triển khai chi tiết: [project-plan.md](project-plan.md).
