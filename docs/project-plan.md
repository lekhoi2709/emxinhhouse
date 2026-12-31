# Kế hoạch dự án Em Xinh House

Ngày cập nhật: 31/12/2026.

Trạng thái: **hoàn thành MVP Giai đoạn 1–5** theo kiến trúc Local-first Modular Monolith ([architecture.md](architecture.md)); sẵn sàng nghiệm thu và chạy thử với dữ liệu thực tế của shop.

> Lưu ý: Tài liệu này thay thế hoàn toàn kế hoạch cũ trong repository.

## 1. Mục tiêu sản phẩm (MVP)

Xây dựng ứng dụng desktop chạy hoàn toàn local trên **macOS** và **Windows** bằng **Tauri v2 + Rust + SQLite + React + TypeScript + TailwindCSS**, giúp chủ shop:
1. Thay thế việc quản lý nhập hàng thủ công trên Google Sheet (đặc biệt giải quyết lỗi merge ô, gộp nhiều màu/size và tính tay tỷ giá / ship cân nặng / giá vốn).
2. Tự động theo dõi tồn kho theo từng **mẫu × màu × size (SKU)**.
3. Thực hiện xuất kho **bán lẻ offline tại shop** nhanh gọn và nắm rõ doanh thu / lợi nhuận thực tế.
4. Import dữ liệu trực tiếp từ file **Excel / Google Sheet (`.xlsx`)** có bước xem trước & đối chiếu.
5. Lưu toàn bộ dữ liệu trong **1 thư mục duy nhất trên máy tính**, tự động sao lưu an toàn.

## 2. Lộ trình triển khai theo giai đoạn

### Giai đoạn 1 — Khởi tạo nền tảng Desktop Local
- Khởi tạo project **Tauri v2** (React + TypeScript + TailwindCSS + Rust).
- Thiết lập cơ chế chọn/lưu **Thư mục dữ liệu chính** trên máy tính (`data/`, `backups/`, `attachments/`, `exports/`).
- Tích hợp **SQLite** qua `sqlx` + hệ thống migration tự động chạy khi mở app.
- Xây dựng module `storage` hỗ trợ tự động backup file `inventory.db` (khi khởi động/đóng app hoặc theo ngày) và khôi phục từ file backup.
- Cấu hình **Repository layer** và quy ước kiểu dữ liệu tiền tệ (không dùng floating point cho VND/CNY).

**Tiêu chí hoàn thành:** Mở app lên trên macOS/Windows tự tạo thư mục dữ liệu, tự tạo DB SQLite, backup & restore hoạt động đúng mà không cần cài đặt gì thêm.

### Giai đoạn 2 — Quản lý Đợt nhập, Đơn shop & Tính giá vốn
- Module `batches`: CRUD đợt hàng, đợt con, nhiều mã tổng trung chuyển, tự tính thời gian chờ từ ngày giờ đặt – nhận.
- Module `purchase_orders`: CRUD đơn theo shop, trạng thái (`Đã đặt`, `Đang trung chuyển`, `Đã nhận`, `Đã hủy`), nhập nhiều voucher/giảm giá cộng tự động, phí thanh toán/chuyển đổi ngoại tệ, ship nội địa.
- Hỗ trợ bảng tính **phân bổ ship trung chuyển theo cân nặng** (như đơn 1688: kg đầu, kg thêm, thuế & chi phí khác).
- Module `products` & `purchase_order_items`: tách từng biến thể mẫu × màu × size thành từng dòng độc lập; tự tính **tỷ giá thực** và **giá vốn gốc / giá vốn sau giảm** cho từng sản phẩm (kể cả phần dư làm tròn).
- Hỗ trợ đính kèm ảnh sản phẩm, bill thanh toán, ghi chú chất lượng hàng hóa.

**Tiêu chí hoàn thành:** Nhập lại thử các tình huống khó trong 6 đợt Google Sheet cũ (Đợt 1 có đơn hủy/2 màu, Đợt 2 có phân bổ ship theo kg, Đợt 6 có nhiều mẫu trong 1 đơn shop) ra đúng số tiền VND/CNY và giá vốn từng cái.

### Giai đoạn 3 — Kho hàng & Xuất kho bán lẻ offline
- Tự động tăng tồn kho (`stock_movements` loại `IMPORT`) khi đơn shop được xác nhận `Đã nhận`.
- Màn hình **Tồn kho**: tìm kiếm/lọc nhanh theo tên sản phẩm, màu, size, shop, đợt nhập; xem giá vốn và số lượng tồn thực tế.
- Module `sales`: màn hình **Bán lẻ offline tại shop** — thêm nhiều SKU vào 1 phiếu bán, nhập số lượng/giá bán thực tế, tự động trừ tồn kho trong transaction SQLite, lưu snapshot giá vốn để tính doanh thu & lợi nhuận chính xác.
- Lịch sử phiếu bán và sổ cái nhập/xuất kho theo từng SKU.

**Tiêu chí hoàn thành:** Quy trình từ Nhận hàng → Cộng tồn → Bán lẻ offline → Trừ tồn → Xem lãi/lỗ chạy trọn vẹn; không cho phép xuất âm kho ngoài kiểm soát; hủy/đảo thao tác giữ đúng dấu vết.

### Giai đoạn 4 — Import & Export Excel / Google Sheet (`.xlsx`)
- Đọc file `.xlsx` trực tiếp trong Rust bằng `calamine`.
- Luồng Import **3 bước**:
  1. Chọn file `.xlsx` (hỗ trợ cả **template file Google Sheet cũ** nhiều sheet `ĐỢT 1..N` lẫn **template Excel chuẩn** của app).
  2. **Preview & Mapping:** hiển thị bảng xem trước, cảnh báo các dòng cần kiểm tra (ô merge, nhiều màu/size gộp 1 dòng, comment tay, bảng ship cân nặng, dòng đơn hủy) để chủ shop chỉnh/tách nhanh trước khi lưu.
  3. **Commit an toàn:** tự tạo 1 bản backup DB trước khi import, lưu `import_logs` chống import trùng, ghi toàn bộ trong transaction.
- Tính năng **Export `.xlsx`**: xuất danh sách đợt nhập, tồn kho hoặc báo cáo bán lẻ ra thư mục `exports/` để chủ shop dễ lưu trữ/gửi khi cần.

**Tiêu chí hoàn thành:** Import được file Google Sheet 6 đợt thực tế vào app không mất dữ liệu và số tổng từng đợt khớp với file gốc.

### Giai đoạn 5 — Hoàn thiện UI, kiểm thử & đóng gói
- Tối ưu trải nghiệm thao tác nhanh bằng bàn phím cho màn hình nhập đơn và bán lẻ.
- Kiểm thử tự động (unit test cho công thức tỷ giá / phân bổ ship / giá vốn / làm tròn; integration test với SQLite tạm cho import và transaction kho).
- Đóng gói bộ cài cho **macOS** (`.dmg`) và **Windows** (`.msi` / `.exe`), có thể tự động hóa build đa nền tảng bằng GitHub Actions.
- Chạy thử song song với file Google Sheet của chủ shop trước khi chuyển sang dùng app làm công cụ chính.

## 3. Lộ trình mở rộng sau MVP (tùy chọn)
- **Kết nối điện thoại qua Wi-Fi nhà (LAN):** bật HTTP server nội bộ (`axum`) trong Tauri + quét mã QR để kiểm kho và tạo đơn bán từ điện thoại.
- **Mở rộng nghiệp vụ xuất kho:** đổi trả hàng, xuất hàng mẫu/chụp ảnh/live, điều chỉnh kiểm kê.
- **Thống kê & báo cáo nâng cao:** biểu đồ doanh thu/lợi nhuận theo tháng, sản phẩm bán chạy, tồn đọng lâu ngày, so sánh hiệu suất giữa các shop Taobao/1688.
- **Tauri v2 Mobile hoặc PostgreSQL/Cloud** nếu shop mở rộng quy mô lớn hơn.

## 4. Rủi ro chính & cách giảm thiểu

| Rủi ro | Cách xử lý |
| --- | --- |
| Dữ liệu Google Sheet cũ không đồng nhất (merge ô, comment tay, công thức đặc thù) | Bắt buộc có bước **Preview & Mapping** để người dùng rà soát và chỉnh tay trước khi commit; luôn auto-backup DB trước khi import. |
| Sai lệch tiền do làm tròn VND/CNY | Không dùng float; lưu số nguyên/decimal và phân bổ phần dư để tổng các dòng luôn khớp đúng tổng đơn/tổng kiện. |
| Mất dữ liệu do chỉ lưu local | Auto-backup định kỳ vào `backups/`, nhắc chủ shop định kỳ copy thư mục dữ liệu chính sang USB/Drive cá nhân. |
| Đóng gói khác OS (macOS / Windows) | Thiết lập CI (GitHub Actions) build thử cả `.dmg` và `.msi`/`.exe` sớm từ Giai đoạn 1–2. |
