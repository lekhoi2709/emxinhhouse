import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export const ONBOARDING_STORAGE_KEY = "emxinhhouse-onboarding-done";

interface TourStep {
  selector: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  preferSide?: "right" | "top" | "bottom" | "left";
}

const TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-tour="workspace-switcher"]',
    titleVi: "Chuyển đổi 3 phân hệ làm việc",
    titleEn: "Switch between 3 workspaces",
    descVi:
      "Bấm vào đây để chuyển nhanh giữa Xuất/Nhập/Tồn kho, Quản lý sản phẩm và Quản lý thu chi.",
    descEn:
      "Switch quickly between Warehouse & Stock, Products & SKUs, and Cashflow.",
    preferSide: "right",
  },
  {
    selector: '[data-tour="sidebar-nav"]',
    titleVi: "Điều hướng nhanh trong phân hệ",
    titleEn: "Workspace navigation",
    descVi:
      "Bắt đầu từ Tổng quan để xem biên lợi nhuận, tạo đợt nhập hàng, bán lẻ và in hoá đơn. Hỗ trợ phím tắt ⌘1..6.",
    descEn:
      "Check profit health in Overview, manage batches, ring up sales, and print receipts. Supports ⌘1..6.",
    preferSide: "right",
  },
  {
    selector: '[data-tour="quick-search"]',
    titleVi: "Bảng lệnh nhanh ⌘K",
    titleEn: "Quick Command Palette (⌘K)",
    descVi:
      "Nhấn ⌘K bất cứ lúc nào để nhảy ngay tới mọi màn hình, đổi giao diện sáng/tối hoặc tạo mới.",
    descEn:
      "Press ⌘K anywhere to jump to any screen, toggle theme, or run quick actions.",
    preferSide: "right",
  },
  {
    selector: '[data-tour="sidebar-collapse"]',
    titleVi: "Thu gọn & co giãn thanh bên",
    titleEn: "Collapse & resize sidebar",
    descVi:
      "Bấm nút này (hoặc ⌘B) để thu gọn menu thành thanh icon, hoặc kéo mép phải để chỉnh độ rộng.",
    descEn:
      "Click here (or press ⌘B) to collapse into an icon rail, or drag the right edge to resize.",
    preferSide: "right",
  },
  {
    selector: '[data-tour="main-workspace"]',
    titleVi: "Bảng dữ liệu tuỳ chỉnh như Excel",
    titleEn: "Excel-like customizable tables",
    descVi:
      "Ở mọi bảng dữ liệu, bạn có thể kéo mép tiêu đề cột để chỉnh độ rộng, kéo tiêu đề để đổi vị trí cột — app tự động lưu lại.",
    descEn:
      "On any table, drag column edges to resize and drag headers to reorder — your layout saves automatically.",
    preferSide: "bottom",
  },
  {
    selector: '[data-tour="settings-btn"]',
    titleVi: "Cài đặt, Sao lưu & Mở lại hướng dẫn",
    titleEn: "Settings, Backups & Replay guide",
    descVi:
      "Đổi Sáng/Tối, màu nhấn, sao lưu database SQLite local, hoặc mở lại hướng dẫn Coach Marks này bất cứ lúc nào (⌘,).",
    descEn:
      "Customize theme, accent, local SQLite backups, or replay this guide anytime (⌘,).",
    preferSide: "right",
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface CoachMarksProps {
  open: boolean;
  onClose: () => void;
}

export function CoachMarks({ open, onClose }: CoachMarksProps) {
  const { lang } = useI18n();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });

  const finish = useCallback(() => {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, "1");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  const measure = useCallback(() => {
    if (!open) return;
    setVp({ w: window.innerWidth, h: window.innerHeight });
    const step = TOUR_STEPS[stepIdx];
    const el = document.querySelector(step.selector);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    // For the huge main-workspace target, spotlight a focused upper band so the popover sits cleanly below it
    if (step.selector === '[data-tour="main-workspace"]') {
      setRect({
        top: Math.max(12, r.top + 8),
        left: r.left + 12,
        width: Math.min(r.width - 24, 620),
        height: Math.min(r.height - 24, 150),
      });
      return;
    }
    const pad = 6;
    setRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
  }, [open, stepIdx]);

  useEffect(() => {
    if (!open) return;
    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        if (stepIdx < TOUR_STEPS.length - 1) setStepIdx((s) => s + 1);
        else finish();
      } else if (e.key === "ArrowLeft" && stepIdx > 0) {
        e.preventDefault();
        setStepIdx((s) => s - 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, stepIdx, finish]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIdx];
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  // Compute smart clamped popover coordinates
  const cardW = 320;
  const cardH = 190;
  const margin = 16;

  let cardTop = Math.max(margin, (vp.h - cardH) / 2);
  let cardLeft = Math.max(margin, (vp.w - cardW) / 2);

  if (rect) {
    const prefer = step.preferSide ?? "right";
    if (prefer === "right" && rect.left + rect.width + cardW + margin * 2 <= vp.w) {
      cardLeft = rect.left + rect.width + 14;
      cardTop = rect.top + rect.height / 2 - cardH / 2;
    } else if (prefer === "bottom" && rect.top + rect.height + cardH + margin * 2 <= vp.h) {
      cardLeft = rect.left;
      cardTop = rect.top + rect.height + 14;
    } else if (rect.top - cardH - margin * 2 >= 0) {
      cardLeft = rect.left;
      cardTop = rect.top - cardH - 14;
    } else {
      cardLeft = Math.min(vp.w - cardW - margin, rect.left + rect.width + 14);
      cardTop = rect.top;
    }
    cardTop = Math.max(margin, Math.min(vp.h - cardH - margin, cardTop));
    cardLeft = Math.max(margin, Math.min(vp.w - cardW - margin, cardLeft));
  }

  return (
    <div
      className="fixed inset-0 z-[60]"
      role="dialog"
      aria-modal="true"
      aria-label="User Onboarding Coach Marks"
    >
      {/* Dimmed backdrop with smooth animated SVG spotlight cutout */}
      <svg
        className="pointer-events-auto fixed inset-0 h-full w-full cursor-pointer"
        onClick={finish}
      >
        <defs>
          <mask id="emxinh-coach-mask">
            <rect width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx={10}
                ry={10}
                fill="black"
                className="transition-all duration-300 ease-out"
              />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(9, 9, 11, 0.56)"
          mask="url(#emxinh-coach-mask)"
        />
      </svg>

      {/* Crisp accent highlight ring around active target */}
      {rect && (
        <div
          style={{
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          }}
          className="pointer-events-none fixed rounded-[10px] ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-transparent transition-all duration-300 ease-out"
        />
      )}

      {/* Anchored Coach Mark Popover Card */}
      <div
        style={{
          top: `${cardTop}px`,
          left: `${cardLeft}px`,
          width: `${cardW}px`,
          boxShadow: "var(--shadow-modal)",
        }}
        onClick={(e) => e.stopPropagation()}
        className="fixed rounded-2xl border border-border/90 bg-surface p-5 transition-all duration-300 ease-out"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-accent">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="tabular-nums">
              {stepIdx + 1} / {TOUR_STEPS.length}
            </span>
          </span>
          <button
            type="button"
            onClick={finish}
            aria-label="Close"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        <h3 className="font-display mt-2 text-[15.5px] font-medium text-foreground">
          {lang === "en" ? step.titleEn : step.titleVi}
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          {lang === "en" ? step.descEn : step.descVi}
        </p>

        {/* Progress dots + Controls */}
        <div className="mt-4 flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            {TOUR_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={`Step ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIdx
                    ? "w-4 bg-[var(--accent)]"
                    : "w-1.5 bg-border-strong hover:bg-muted"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {stepIdx > 0 ? (
              <button
                type="button"
                onClick={() => setStepIdx((s) => s - 1)}
                className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                {lang === "en" ? "Back" : "Trước"}
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                className="inline-flex h-7 items-center rounded-lg px-2 text-xs text-muted hover:bg-surface-hover hover:text-foreground"
              >
                {lang === "en" ? "Skip" : "Bỏ qua"}
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={finish}
                className="btn-accent inline-flex h-7 items-center rounded-lg px-3 text-xs font-medium"
              >
                {lang === "en" ? "Done" : "Hoàn tất"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((s) => s + 1)}
                className="btn-accent inline-flex h-7 items-center gap-0.5 rounded-lg px-2.5 text-xs font-medium"
              >
                {lang === "en" ? "Next" : "Tiếp"}
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
