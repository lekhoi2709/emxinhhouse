import { ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl";

const SIZE_CLASS: Record<ModalSize, string> = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  "2xl": "max-w-5xl",
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  headerActions?: ReactNode;
  size?: ModalSize;
  ariaLabel?: string;
  children: ReactNode;
  bodyClassName?: string;
  closeLabel?: string;
}

/**
 * Unified, accessible, animated pop-up modal used across all table row details,
 * editors, and overlays. Respects prefers-reduced-motion and semantic palette tokens.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  headerActions,
  size = "lg",
  ariaLabel,
  children,
  bodyClassName = "p-5",
  closeLabel = "Close",
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className={cn(
          "animate-modal-in flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-border/90 bg-surface",
          SIZE_CLASS[size]
        )}
      >
        {(title || headerActions) && (
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 px-6 py-4">
            <div className="min-w-0">
              {title && (
                <div className="font-display text-[17px] font-medium leading-snug text-foreground">
                  {title}
                </div>
              )}
              {subtitle && (
                <div className="mt-0.5 text-xs text-muted">{subtitle}</div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {headerActions}
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </header>
        )}

        <div className={cn("min-h-0 flex-1 overflow-y-auto", bodyClassName)}>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
