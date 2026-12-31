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
        className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-zinc-500 dark:text-zinc-400" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              {lang === "en" ? "Keyboard shortcuts" : "Phím tắt"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <ul className="mt-2 divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
          {rows.map((r) => (
            <li key={r.keys} className="flex items-center justify-between gap-4 py-2.5 text-xs">
              <span className="text-zinc-600 dark:text-zinc-300">{r.desc}</span>
              <kbd className="shrink-0 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
                {r.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
