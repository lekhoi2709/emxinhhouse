import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutGroup {
  heading: string;
  items: { keys: string; desc: string }[];
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { lang } = useI18n();

  const groups: ShortcutGroup[] =
    lang === "en"
      ? [
          {
            heading: "Navigation",
            items: [
              { keys: "⌘ / Ctrl + K", desc: "Open Command Palette & instant search" },
              { keys: "⌘ / Ctrl + 1..5", desc: "Switch screens in active workspace" },
              { keys: "⌘ / Ctrl + ,", desc: "Open Settings & appearance" },
              { keys: "⌘ / Ctrl + B", desc: "Collapse or expand sidebar" },
            ],
          },
          {
            heading: "Quick actions",
            items: [
              { keys: "N", desc: "Create new item in current screen" },
              { keys: "/", desc: "Focus search input" },
              { keys: "Esc", desc: "Close active modal or dialog" },
              { keys: "?  or  ⌘ / Ctrl + /", desc: "Toggle shortcuts guide" },
            ],
          },
        ]
      : [
          {
            heading: "Điều hướng",
            items: [
              { keys: "⌘ / Ctrl + K", desc: "Mở bảng lệnh nhanh & tìm dữ liệu" },
              { keys: "⌘ / Ctrl + 1..5", desc: "Chuyển màn hình trong phân hệ đang chọn" },
              { keys: "⌘ / Ctrl + ,", desc: "Mở Cài đặt & giao diện" },
              { keys: "⌘ / Ctrl + B", desc: "Thu gọn hoặc mở rộng thanh menu trái" },
            ],
          },
          {
            heading: "Thao tác nhanh",
            items: [
              { keys: "N", desc: "Tạo mới tại màn hình đang xem" },
              { keys: "/", desc: "Đưa con trỏ vào ô tìm kiếm" },
              { keys: "Esc", desc: "Đóng hộp thoại đang mở" },
              { keys: "?  hoặc  ⌘ / Ctrl + /", desc: "Mở / đóng bảng phím tắt" },
            ],
          },
        ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={lang === "en" ? "Keyboard shortcuts" : "Phím tắt"}
      subtitle={
        lang === "en"
          ? "Navigate and ring orders without leaving the keyboard."
          : "Thao tác nhanh toàn ứng dụng không cần rời bàn phím."
      }
    >
      <div className="space-y-4">
        {groups.map((group) => (
          <div key={group.heading}>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
              {group.heading}
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {group.items.map((r) => (
                <li
                  key={r.keys}
                  className="flex items-center justify-between gap-4 px-3 py-2 text-xs"
                >
                  <span className="text-subtle">{r.desc}</span>
                  <kbd className="shrink-0 rounded border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                    {r.keys}
                  </kbd>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}
