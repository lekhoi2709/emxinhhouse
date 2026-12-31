# Em Xinh House

Ứng dụng desktop **quản lý kho hàng (nhập/xuất)** chạy hoàn toàn **local** cho shop kinh doanh cá nhân tại gia, hỗ trợ **macOS** và **Windows**.

- **Desktop & Backend:** Tauri v2 + Rust (Modular Monolith)
- **Frontend:** React + TypeScript + Vite + TailwindCSS
- **Database:** SQLite (`sqlx`), lưu file trực tiếp trong thư mục dữ liệu do người dùng chọn
- **Excel / Google Sheet:** Đọc/ghi `.xlsx` (`calamine`, `rust_xlsxwriter`)

Tài liệu thiết kế:
- Kiến trúc tổng thể: [docs/architecture.md](docs/architecture.md)
- Kế hoạch dự án: [docs/project-plan.md](docs/project-plan.md)
- Quyết định kiến trúc (ADR): [docs/adr/0001-local-first-tauri-sqlite.md](docs/adr/0001-local-first-tauri-sqlite.md)
- Từ điển thuật ngữ domain: [GLOSSARY.md](GLOSSARY.md)

## Cấu trúc dự án

```text
emxinhhouse/
├── docs/                    # Kiến trúc, kế hoạch, ADR và hướng dẫn agent
├── src/                     # Frontend: React + TypeScript + TailwindCSS
│   ├── components/ui/       # UI components dùng chung
│   ├── features/            # Màn hình & logic theo nghiệp vụ (batches, purchase-orders, ...)
│   ├── lib/                 # Tauri IPC wrapper & tiện ích dùng chung
│   └── styles/              # TailwindCSS global styles
├── src-tauri/               # Backend Rust (Tauri v2 Modular Monolith)
│   ├── capabilities/        # Phân quyền Tauri v2
│   ├── migrations/          # SQLite schema migrations
│   └── src/
│       ├── db/              # Kết nối SQLite, migration runner, repository helpers
│       ├── domain/          # Kiểu tiền tệ (Vnd, CnyFen) và domain error
│       └── modules/         # batches, purchase_orders, products, inventory, sales, imports, storage
├── GLOSSARY.md
├── index.html
├── package.json
├── rust-toolchain.toml
├── tsconfig.json
└── vite.config.ts
```

## Thư mục dữ liệu local (khi chạy app)

Toàn bộ dữ liệu nằm gọn trong 1 thư mục do người dùng chọn (ví dụ `~/EmXinhHouse/` hoặc `D:\EmXinhHouse\`):

```text
EmXinhHouse/
├── data/inventory.db        # Database SQLite chính
├── backups/                 # Auto-backup định kỳ & trước khi import lớn
├── attachments/             # Ảnh sản phẩm, bill thanh toán, ảnh hàng lỗi
└── exports/                 # File Excel (.xlsx) / CSV xuất ra
```

## Yêu cầu môi trường phát triển

- **Node.js** (LTS) & **pnpm** (`12.18.0`)
- **Rust** (`stable`) & toolchain nền tảng cho Tauri v2:
  - macOS: Xcode Command Line Tools (`xcode-select --install`)
  - Windows: Microsoft C++ Build Tools + WebView2 Runtime

## Lệnh phát triển

```sh
# Cài dependencies frontend
pnpm install

# Chạy app desktop ở chế độ dev (tự bật FE + Rust BE + SQLite)
pnpm tauri dev

# Kiểm tra TypeScript & build frontend
pnpm typecheck
pnpm build

# Kiểm tra & test Rust backend
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml

# Đóng gói bộ cài (.dmg trên macOS, .msi/.exe trên Windows)
pnpm tauri build
```

> Lưu ý: Hiện repo đang ở giai đoạn **khung cấu trúc dự án (scaffold)** để chuẩn bị triển khai Giai đoạn 1 (infrastructure: thư mục dữ liệu local, SQLite migrations, auto-backup). Các icon ứng dụng sẽ được sinh/bổ sung bằng `pnpm tauri icon <path-to-png>`.
