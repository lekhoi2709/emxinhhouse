# ADR 0001: Local-first Desktop App với Tauri v2, Rust, React và SQLite

- **Trạng thái:** Accepted
- **Ngày:** 31/12/2026

## Bối cảnh

Em Xinh House là shop kinh doanh quần áo cá nhân tại gia, hiện quản lý đơn nhập hàng bằng Google Sheet thủ công. Chủ shop cần một ứng dụng chạy **hoàn toàn local**, mở lên là dùng được ngay trên **macOS** và **Windows**, dữ liệu (database, ảnh, bill, file export, backup) nằm gọn trong một thư mục trên máy tính người dùng.

## Quyết định

1. **Desktop shell & backend:** Dùng **Tauri v2** + **Rust** theo kiến trúc **Modular Monolith** (1 binary duy nhất, không dùng microservices).
2. **Frontend:** Dùng **React + TypeScript + Vite + TailwindCSS**.
3. **Database:** Dùng **SQLite** thông qua `sqlx`, lưu tại `<data_root>/data/inventory.db`, tách tầng Repository để dễ đổi backend DB nếu mở rộng sau này.
4. **File & Backup:** Lưu toàn bộ dữ liệu nghiệp vụ trong một thư mục `data_root` do người dùng chọn (`data/`, `backups/`, `attachments/`, `exports/`). Tự động backup `.db` trước khi import lớn và theo định kỳ.
5. **Tiền tệ:** Không dùng floating point (`f32`/`f64`) cho tiền tệ; lưu VND bằng số nguyên đồng (`i64`) và CNY bằng đơn vị `fen` (`i64`, 1 CNY = 100 fen) hoặc decimal chính xác.

## Lý do chọn SQLite thay vì PostgreSQL

- **Zero-setup:** Không cần cài PostgreSQL server, Docker hay cấu hình service/port/password trên máy chủ shop.
- **Dễ sao lưu & di chuyển:** Một file `.db` duy nhất, copy cả thư mục là xong backup.
- **Hiệu năng:** Nhanh và đủ lớn cho quy mô shop cá nhân.

## Hệ quả & hướng mở rộng

- Mở rộng cho **điện thoại trong mạng Wi-Fi nhà (LAN):** có thể bật thêm HTTP server nhỏ (`axum`) nhúng trong Tauri backend khi người dùng bật tùy chọn kết nối LAN.
- Mở rộng **mobile app độc lập:** Tauri v2 hỗ trợ build iOS/Android từ cùng codebase React + Rust.
- Mở rộng **multi-user/cloud:** thay adapter tầng Repository sang PostgreSQL khi thực sự cần ghi đồng thời từ nhiều thiết bị qua internet.
