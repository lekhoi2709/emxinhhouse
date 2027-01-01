import { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
  busy?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "danger",
  busy = false,
}: ConfirmDialogProps) {
  const { lang } = useI18n();

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      size="sm"
      title={
        <span className="inline-flex items-center gap-2">
          {tone === "danger" && (
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
              strokeWidth={1.8}
            />
          )}
          <span>{title}</span>
        </span>
      }
      bodyClassName="p-5"
    >
      <div className="text-xs leading-relaxed text-subtle">{description}</div>

      <div className="mt-5 flex justify-end gap-2 border-t border-border/80 pt-4">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
        >
          {cancelLabel ?? (lang === "en" ? "Cancel" : "Huỷ")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onConfirm()}
          className={
            tone === "danger"
              ? "inline-flex h-9 items-center rounded-lg bg-rose-600 px-4 text-xs font-medium text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-500"
              : "btn-accent inline-flex h-9 items-center rounded-lg px-4 text-xs font-medium disabled:opacity-50"
          }
        >
          {busy
            ? lang === "en"
              ? "Working..."
              : "Đang xử lý..."
            : confirmLabel ?? (lang === "en" ? "Confirm" : "Xác nhận")}
        </button>
      </div>
    </Modal>
  );
}
