import { Keyboard, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { lang } = useI18n();
  if (!open) return null;

  const rows: { keys: string; desc: string }[] =
    lang === "en"
      ? [
          { keys: "⌘ / Ctrl + K", desc: "Open Command Palette (switch workspace & jump)" },
          { keys: "⌘ / Ctrl + 1..5", desc: "Switch screens in active workspace" },
          { keys: "⌘ / Ctrl + ,", desc: "Open Settings & Workspace customization" },
          { keys: "⌘ / Ctrl + B", desc: "Collapse or expand the left sidebar" },
          { keys: "N", desc: "Create new item in the current screen" },
          { keys: "/", desc: "Focus search input in the current screen" },
          { keys: "Esc", desc: "Close active panel, dialog, or form" },
          { keys: "?  or  ⌘ / Ctrl + /", desc: "Open or close this shortcuts guide" },
        ]
      : [
          { keys: "⌘ / Ctrl + K", desc: "Mở bảng lệnh nhanh (chuyển phân hệ & nhảy trang)" },
          { keys: "⌘ / Ctrl + 1..5", desc: "Chuyển nhanh các màn hình trong phân hệ đang chọn" },
          { keys: "⌘ / Ctrl + ,", desc: "Mở nhanh Cài đặt (biểu tượng bánh răng)" },
          { keys: "⌘ / Ctrl + B", desc: "Thu gọn hoặc mở rộng thanh menu bên trái" },
          { keys: "N", desc: "Mở form tạo mới tại màn hình đang xem" },
          { keys: "/", desc: "Đưa con trỏ vào ô tìm kiếm" },
          { keys: "Esc", desc: "Đóng bảng chi tiết / hộp thoại đang mở" },
          { keys: "?  hoặc  ⌘ / Ctrl + /", desc: "Mở / đóng bảng tra cứu phím tắt" },
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-muted" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-foreground">
              {lang === "en" ? "Keyboard shortcuts" : "Phím tắt"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <ul className="mt-2 divide-y divide-border">
          {rows.map((r) => (
            <li key={r.keys} className="flex items-center justify-between gap-4 py-2.5 text-xs">
              <span className="text-subtle">{r.desc}</span>
              <kbd className="shrink-0 rounded border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                {r.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
