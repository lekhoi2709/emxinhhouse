import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Calendar as CalendarIcon,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Filter,
  Layers,
  List,
  MapPin,
  Package,
  Pencil,
  Percent,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavSection, WorkspaceId } from "@/components/ui/Sidebar";
import { useToast } from "@/components/ui/Toast";
import { BatchSummary, listBatches } from "@/features/batches/api";
import { Promotion, listPromotions } from "@/features/promotions/api";
import { cn } from "@/lib/cn";
import { extractErrorMessage, formatVnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { CalendarEventStyle, usePreferences } from "@/lib/preferences";
import {
  CalendarEvent,
  CalendarEventCategory,
  createCalendarEvent,
  deleteCalendarEvent,
  listCalendarEvents,
  toggleCalendarEventDone,
  updateCalendarEvent,
} from "./api";
import { BoutiqueHolidayPreset, getHolidaysForYear } from "./holidays";

type CalendarViewMode = "month" | "week" | "agenda";
type CategoryFilter = "all" | CalendarEventCategory;

interface CalendarDisplayItem {
  key: string;
  source: "custom" | "batch_order" | "batch_receive" | "promotion" | "holiday";
  title: string;
  category: CalendarEventCategory;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (inclusive)
  startTime?: string | null;
  endTime?: string | null;
  allDay: boolean;
  color: string;
  location?: string | null;
  note?: string | null;
  isDone?: boolean;
  badgeText?: string;
  rawEvent?: CalendarEvent;
  rawBatch?: BatchSummary;
  rawPromo?: Promotion;
  rawHoliday?: BoutiqueHolidayPreset;
}

interface WeekBarSegment {
  item: CalendarDisplayItem;
  startCol: number; // 0..6
  endCol: number; // 0..6
  span: number; // 1..7
  lane: number; // 0..N
  continuesLeft: boolean;
  continuesRight: boolean;
}

interface CalendarViewProps {
  onNavigate?: (section: NavSection, workspace?: WorkspaceId) => void;
}

const SYNC_PREF_KEY = "emxinhhouse-calendar-show-synced";
const HOLIDAY_PREF_KEY = "emxinhhouse-calendar-show-holidays";

const CATEGORY_META: Record<
  CalendarEventCategory,
  { labelVi: string; labelEn: string; color: string; toneClass: string }
> = {
  shop_event: {
    labelVi: "Sự kiện shop",
    labelEn: "Shop event",
    color: "var(--accent)",
    toneClass: "cal-ribbon-accent",
  },
  promotion: {
    labelVi: "Khuyến mãi",
    labelEn: "Promotion",
    color: "#c95d47",
    toneClass:
      "bg-[#faeae6] text-[#6c2b1e] dark:bg-[#35201c] dark:text-[#f8ded8]",
  },
  holiday: {
    labelVi: "Ngày lễ & Sale",
    labelEn: "Holiday & Sale",
    color: "#b88228",
    toneClass:
      "bg-[#f8f0df] text-[#63440f] dark:bg-[#312819] dark:text-[#f4e5c8]",
  },
  import_order: {
    labelVi: "Đặt / Nhập hàng",
    labelEn: "Import / Order",
    color: "#6f5fa0",
    toneClass:
      "bg-[#eeeaf7] text-[#3a2e5c] dark:bg-[#252035] dark:text-[#e4dff5]",
  },
  restock: {
    labelVi: "Soạn / Ra hàng",
    labelEn: "Restock / Drop",
    color: "#3f7f69",
    toneClass:
      "bg-[#e5f2ed] text-[#1d4d3d] dark:bg-[#1b2d27] dark:text-[#d5eee5]",
  },
  reminder: {
    labelVi: "Nhắc việc",
    labelEn: "Reminder",
    color: "#7c6b72",
    toneClass:
      "bg-[#f1ecee] text-[#44373c] dark:bg-[#292326] dark:text-[#e5dce0]",
  },
};

const CURATED_SWATCHES = [
  {
    hex: "#9e3b5c",
    labelVi: "Đỏ rượu Berry",
    labelEn: "Velvet Berry",
    toneClass:
      "bg-[#f8e7ed] text-[#5c1d33] dark:bg-[#331c24] dark:text-[#f6dce4]",
  },
  {
    hex: "#c95d47",
    labelVi: "Hồng đất",
    labelEn: "Terracotta Rose",
    toneClass: CATEGORY_META.promotion.toneClass,
  },
  {
    hex: "#b88228",
    labelVi: "Vàng Champagne",
    labelEn: "Champagne Gold",
    toneClass: CATEGORY_META.holiday.toneClass,
  },
  {
    hex: "#6f5fa0",
    labelVi: "Tím mận",
    labelEn: "Parisian Plum",
    toneClass: CATEGORY_META.import_order.toneClass,
  },
  {
    hex: "#3f7f69",
    labelVi: "Xanh rêu dịu",
    labelEn: "Atelier Sage",
    toneClass: CATEGORY_META.restock.toneClass,
  },
  {
    hex: "#7c6b72",
    labelVi: "Nâu xám",
    labelEn: "Warm Taupe",
    toneClass: CATEGORY_META.reminder.toneClass,
  },
];

function getOpaqueToneClass(
  color: string,
  category: CalendarEventCategory
): string {
  const match = CURATED_SWATCHES.find(
    (s) => s.hex.toLowerCase() === color.toLowerCase()
  );
  if (match) return match.toneClass;
  return CATEGORY_META[category]?.toneClass ?? CATEGORY_META.shop_event.toneClass;
}

const ALL_CATEGORIES: CalendarEventCategory[] = [
  "shop_event",
  "promotion",
  "holiday",
  "import_order",
  "restock",
  "reminder",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function extractIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffDays(aIso: string, bIso: string): number {
  const a = Date.UTC(
    Number(aIso.slice(0, 4)),
    Number(aIso.slice(5, 7)) - 1,
    Number(aIso.slice(8, 10))
  );
  const b = Date.UTC(
    Number(bIso.slice(0, 4)),
    Number(bIso.slice(5, 7)) - 1,
    Number(bIso.slice(8, 10))
  );
  return Math.round((b - a) / 86_400_000);
}

function addDays(iso: string, delta: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + delta);
  return toIsoDate(d);
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - offset);
  return copy;
}

function buildMonthWeeks(
  year: number,
  monthIndex: number
): { iso: string; day: number; inMonth: boolean }[][] {
  const first = new Date(year, monthIndex, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, monthIndex, 1 - startOffset);
  const cells: { iso: string; day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + i
    );
    cells.push({
      iso: toIsoDate(cur),
      day: cur.getDate(),
      inMonth: cur.getMonth() === monthIndex,
    });
  }
  const weeks: { iso: string; day: number; inMonth: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const slice = cells.slice(w * 7, w * 7 + 7);
    if (w === 5 && slice.every((c) => !c.inMonth)) break;
    weeks.push(slice);
  }
  return weeks;
}

/**
 * Allocates deterministic horizontal lanes for every event intersecting a 7-day week row
 * so multi-day campaigns, holidays, and lookbook shoots render as continuous ribbons.
 */
function layoutWeekSegments(
  weekCells: { iso: string }[],
  items: CalendarDisplayItem[],
  maxVisibleLanes: number
): {
  visibleSegments: WeekBarSegment[];
  overflowByCol: number[];
} {
  const weekStart = weekCells[0].iso;
  const weekEnd = weekCells[6].iso;

  const intersecting = items
    .filter((it) => it.startDate <= weekEnd && it.endDate >= weekStart)
    .map((item) => {
      const startCol = Math.max(0, Math.min(6, diffDays(weekStart, item.startDate)));
      const endCol = Math.max(0, Math.min(6, diffDays(weekStart, item.endDate)));
      return {
        item,
        startCol,
        endCol,
        span: endCol - startCol + 1,
        continuesLeft: item.startDate < weekStart,
        continuesRight: item.endDate > weekEnd,
      };
    })
    .sort((a, b) => {
      // Multi-day spanning ribbons pack cleanly at top; longer spans first
      if (b.span !== a.span) return b.span - a.span;
      if (a.startCol !== b.startCol) return a.startCol - b.startCol;
      if (a.item.allDay !== b.item.allDay) return a.item.allDay ? -1 : 1;
      const ta = a.item.startTime ?? "";
      const tb = b.item.startTime ?? "";
      if (ta !== tb) return ta.localeCompare(tb);
      return a.item.title.localeCompare(b.item.title);
    });

  const lanes: boolean[][] = [];
  const placed: WeekBarSegment[] = [];

  for (const seg of intersecting) {
    let chosenLane = -1;
    for (let l = 0; l < lanes.length; l++) {
      let free = true;
      for (let c = seg.startCol; c <= seg.endCol; c++) {
        if (lanes[l][c]) {
          free = false;
          break;
        }
      }
      if (free) {
        chosenLane = l;
        break;
      }
    }
    if (chosenLane === -1) {
      chosenLane = lanes.length;
      lanes.push([false, false, false, false, false, false, false]);
    }
    for (let c = seg.startCol; c <= seg.endCol; c++) {
      lanes[chosenLane][c] = true;
    }
    placed.push({ ...seg, lane: chosenLane });
  }

  const visibleSegments = placed.filter((s) => s.lane < maxVisibleLanes);
  const overflowByCol = [0, 0, 0, 0, 0, 0, 0];
  for (const s of placed) {
    if (s.lane >= maxVisibleLanes) {
      for (let c = s.startCol; c <= s.endCol; c++) {
        overflowByCol[c] += 1;
      }
    }
  }

  return { visibleSegments, overflowByCol };
}

function formatMonthTitle(year: number, monthIndex: number, lang: string): string {
  if (lang === "en") {
    return new Date(year, monthIndex, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }
  return `Tháng ${monthIndex + 1}, ${year}`;
}

function getWeekdayName(iso: string, lang: string): string {
  const d = parseIsoDate(iso);
  if (lang === "en") {
    return d.toLocaleDateString("en-US", { weekday: "long" });
  }
  const weekdays = [
    "Chủ Nhật",
    "Thứ Hai",
    "Thứ Ba",
    "Thứ Tư",
    "Thứ Năm",
    "Thứ Sáu",
    "Thứ Bảy",
  ];
  return weekdays[d.getDay()];
}

function formatMonthYear(iso: string, lang: string): string {
  const d = parseIsoDate(iso);
  if (lang === "en") {
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }
  return `Tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

function formatFullDayLabel(iso: string, lang: string): string {
  const d = parseIsoDate(iso);
  if (lang === "en") {
    return d.toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  return `${getWeekdayName(iso, lang)}, ${pad2(d.getDate())} tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function formatDayMonth(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function occursOnDate(item: CalendarDisplayItem, iso: string): boolean {
  return item.startDate <= iso && iso <= item.endDate;
}

function loadBoolPref(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  const raw = window.localStorage.getItem(key);
  if (raw === null) return fallback;
  return raw === "true";
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function CalendarView({ onNavigate }: CalendarViewProps) {
  const { lang } = useI18n();
  const { prefs, updatePrefs } = usePreferences();
  const isCompact = prefs.density === "compact";
  const eventStyle = prefs.calendarEventStyle;
  const maxVisibleLanes = 3;
  const toast = useToast();

  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [cursorDate, setCursorDate] = useState<string>(todayIso);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSynced, setShowSynced] = useState<boolean>(() =>
    loadBoolPref(SYNC_PREF_KEY, true)
  );
  const [showHolidays, setShowHolidays] = useState<boolean>(() =>
    loadBoolPref(HOLIDAY_PREF_KEY, true)
  );

  // Clean popovers for category filter & synced layers (keeps toolbar strictly 1 row!)
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const layersMenuRef = useRef<HTMLDivElement | null>(null);

  // Data sources
  const [customEvents, setCustomEvents] = useState<CalendarEvent[]>([]);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit Event modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] =
    useState<CalendarEventCategory>("shop_event");
  const [formStartDate, setFormStartDate] = useState(todayIso);
  const [formEndDate, setFormEndDate] = useState("");
  const [formAllDay, setFormAllDay] = useState(true);
  const [formStartTime, setFormStartTime] = useState("20:00");
  const [formEndTime, setFormEndTime] = useState("21:30");
  const [formLocation, setFormLocation] = useState("");
  const [formNote, setFormNote] = useState("");
  const [formColor, setFormColor] = useState<string>("");

  // Event Inspector & Delete Dialog
  const [inspectedItem, setInspectedItem] =
    useState<CalendarDisplayItem | null>(null);
  const [pendingDeleteEvent, setPendingDeleteEvent] =
    useState<CalendarEvent | null>(null);

  const cursorParsed = useMemo(() => parseIsoDate(cursorDate), [cursorDate]);
  const viewYear = cursorParsed.getFullYear();
  const viewMonth = cursorParsed.getMonth();

  // Close dropdown menus on outside click or Escape
  useEffect(() => {
    if (!filterMenuOpen && !layersMenuOpen) return;
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (filterMenuOpen && !filterMenuRef.current?.contains(target)) {
        setFilterMenuOpen(false);
      }
      if (layersMenuOpen && !layersMenuRef.current?.contains(target)) {
        setLayersMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFilterMenuOpen(false);
        setLayersMenuOpen(false);
      }
    }
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [filterMenuOpen, layersMenuOpen]);

  const refreshAll = useCallback(async () => {
    setError(null);
    try {
      const [evList, batchList, promoList] = await Promise.all([
        listCalendarEvents(),
        listBatches().catch(() => [] as BatchSummary[]),
        listPromotions(false).catch(() => [] as Promotion[]),
      ]);
      setCustomEvents(evList);
      setBatches(batchList);
      setPromotions(promoList);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const openCreateModal = useCallback(
    (
      prefillDate?: string,
      preset?: {
        title?: string;
        category?: CalendarEventCategory;
        endDate?: string;
        note?: string;
      }
    ) => {
      const baseDate = prefillDate ?? selectedDate ?? todayIso;
      setEditingId(null);
      setFormTitle(preset?.title ?? "");
      setFormCategory(preset?.category ?? "shop_event");
      setFormStartDate(baseDate);
      setFormEndDate(preset?.endDate ?? "");
      setFormAllDay(true);
      setFormStartTime("20:00");
      setFormEndTime("21:30");
      setFormLocation("");
      setFormNote(preset?.note ?? "");
      setFormColor("");
      setEditorOpen(true);
    },
    [selectedDate, todayIso]
  );

  function openEditModal(ev: CalendarEvent) {
    setInspectedItem(null);
    setEditingId(ev.id);
    setFormTitle(ev.title);
    setFormCategory(ev.category);
    setFormStartDate(ev.start_date);
    setFormEndDate(ev.end_date ?? "");
    setFormAllDay(ev.all_day);
    setFormStartTime(ev.start_time ?? "20:00");
    setFormEndTime(ev.end_time ?? "21:30");
    setFormLocation(ev.location ?? "");
    setFormNote(ev.note ?? "");
    setFormColor(ev.color ?? "");
    setEditorOpen(true);
  }

  const stepPeriod = useCallback(
    (dir: -1 | 1) => {
      if (viewMode === "week") {
        const next = addDays(cursorDate, dir * 7);
        setCursorDate(next);
        setSelectedDate(next);
      } else {
        const next = new Date(viewYear, viewMonth + dir, 1);
        const iso = toIsoDate(next);
        setCursorDate(iso);
        setSelectedDate(iso);
      }
    },
    [viewMode, cursorDate, viewYear, viewMonth]
  );

  const jumpToday = useCallback(() => {
    setCursorDate(todayIso);
    setSelectedDate(todayIso);
  }, [todayIso]);

  // Global 'N' shortcut + local calendar navigation keys (← / → / T / M / W / A)
  useEffect(() => {
    function onNewShortcut() {
      openCreateModal(selectedDate);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (
        editorOpen ||
        inspectedItem != null ||
        pendingDeleteEvent != null ||
        isTypingTarget(e.target) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key === "[") {
        e.preventDefault();
        stepPeriod(-1);
      } else if (e.key === "]") {
        e.preventDefault();
        stepPeriod(1);
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        jumpToday();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setViewMode("month");
      } else if (e.key.toLowerCase() === "w") {
        e.preventDefault();
        setViewMode("week");
      } else if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        setViewMode("agenda");
      }
    }
    window.addEventListener("emxinh:new", onNewShortcut);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("emxinh:new", onNewShortcut);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    openCreateModal,
    selectedDate,
    editorOpen,
    inspectedItem,
    pendingDeleteEvent,
    stepPeriod,
    jumpToday,
  ]);

  function toggleLayerSynced() {
    setShowSynced((prev) => {
      const next = !prev;
      window.localStorage.setItem(SYNC_PREF_KEY, String(next));
      return next;
    });
  }

  function toggleLayerHolidays() {
    setShowHolidays((prev) => {
      const next = !prev;
      window.localStorage.setItem(HOLIDAY_PREF_KEY, String(next));
      return next;
    });
  }

  // Merge custom SQLite events + live synced batches/promos + offline holidays
  const allItems = useMemo<CalendarDisplayItem[]>(() => {
    const list: CalendarDisplayItem[] = [];

    for (const ev of customEvents) {
      const catColor = CATEGORY_META[ev.category]?.color ?? "var(--accent)";
      list.push({
        key: `custom-${ev.id}`,
        source: "custom",
        title: ev.title,
        category: ev.category,
        startDate: ev.start_date,
        endDate: ev.end_date || ev.start_date,
        startTime: ev.start_time,
        endTime: ev.end_time,
        allDay: ev.all_day,
        color: ev.color || catColor,
        location: ev.location,
        note: ev.note,
        isDone: ev.is_done,
        rawEvent: ev,
      });
    }

    if (showSynced) {
      for (const b of batches) {
        const ordDate = extractIsoDate(b.ordered_at);
        const recDate = extractIsoDate(b.received_at);
        if (ordDate) {
          list.push({
            key: `batch-ord-${b.id}`,
            source: "batch_order",
            title:
              lang === "en"
                ? `Ordered · ${b.batch_code}`
                : `Đặt hàng · ${b.batch_code}`,
            category: "import_order",
            startDate: ordDate,
            endDate: ordDate,
            allDay: true,
            color: CATEGORY_META.import_order.color,
            location: b.platform.toUpperCase(),
            note:
              b.description ||
              (lang === "en"
                ? `${b.order_count} shop order(s) · ${formatVnd(b.total_paid_vnd)}`
                : `${b.order_count} đơn shop · Tổng TT ${formatVnd(b.total_paid_vnd)}`),
            badgeText: lang === "en" ? "Synced batch" : "Đợt nhập",
            rawBatch: b,
          });
        }
        if (recDate) {
          list.push({
            key: `batch-rec-${b.id}`,
            source: "batch_receive",
            title:
              lang === "en"
                ? `Arrived · ${b.batch_code}`
                : `Hàng về · ${b.batch_code}`,
            category: "restock",
            startDate: recDate,
            endDate: recDate,
            allDay: true,
            color: CATEGORY_META.restock.color,
            location: b.platform.toUpperCase(),
            note:
              b.description ||
              (lang === "en"
                ? `${b.order_count} shop order(s) received`
                : `Nhận kho ${b.order_count} đơn shop`),
            badgeText: lang === "en" ? "Synced batch" : "Hàng về",
            rawBatch: b,
          });
        }
      }

      for (const p of promotions) {
        const start = extractIsoDate(p.starts_at);
        const end = extractIsoDate(p.ends_at);
        if (!start && !end) continue;
        const sDate = start ?? end!;
        const eDate = end && end >= sDate ? end : sDate;
        const discountLabel =
          p.discount_type === "percent"
            ? `-${p.discount_value}%`
            : `-${formatVnd(p.discount_value)}`;
        list.push({
          key: `promo-${p.id}`,
          source: "promotion",
          title: `${p.name} (${discountLabel})`,
          category: "promotion",
          startDate: sDate,
          endDate: eDate,
          allDay: true,
          color: CATEGORY_META.promotion.color,
          location: p.code ? `Code: ${p.code}` : undefined,
          note:
            p.note ||
            (p.min_order_vnd > 0
              ? lang === "en"
                ? `Min order ${formatVnd(p.min_order_vnd)}`
                : `Đơn tối thiểu ${formatVnd(p.min_order_vnd)}`
              : undefined),
          badgeText: p.active
            ? lang === "en"
              ? "Active promo"
              : "KM đang chạy"
            : lang === "en"
              ? "Paused promo"
              : "KM tạm tắt",
          rawPromo: p,
        });
      }
    }

    if (showHolidays) {
      const years = Array.from(
        new Set([
          viewYear - 1,
          viewYear,
          viewYear + 1,
          parseIsoDate(todayIso).getFullYear(),
        ])
      );
      for (const y of years) {
        for (const h of getHolidaysForYear(y)) {
          list.push({
            key: h.id,
            source: "holiday",
            title: lang === "en" ? h.titleEn : h.titleVi,
            category: "holiday",
            startDate: h.startDate,
            endDate: h.endDate ?? h.startDate,
            allDay: true,
            color: CATEGORY_META.holiday.color,
            note: lang === "en" ? h.noteEn : h.noteVi,
            badgeText:
              h.kind === "mega_sale"
                ? lang === "en"
                  ? "Mega sale"
                  : "Ngày sale"
                : lang === "en"
                  ? "Holiday"
                  : "Ngày lễ",
            rawHoliday: h,
          });
        }
      }
    }

    return list.sort((a, b) => {
      if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      const ta = a.startTime ?? "";
      const tb = b.startTime ?? "";
      if (ta !== tb) return ta.localeCompare(tb);
      return a.title.localeCompare(b.title);
    });
  }, [
    customEvents,
    batches,
    promotions,
    showSynced,
    showHolidays,
    viewYear,
    todayIso,
    lang,
  ]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.location ?? ""} ${item.note ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, categoryFilter, searchQuery]);

  const monthWeeks = useMemo(
    () => buildMonthWeeks(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthWeekLayouts = useMemo(
    () =>
      monthWeeks.map((wk) =>
        layoutWeekSegments(wk, filteredItems, maxVisibleLanes)
      ),
    [monthWeeks, filteredItems, maxVisibleLanes]
  );

  const weekDays = useMemo(() => {
    const mon = getMondayOfWeek(cursorParsed);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      return {
        iso: toIsoDate(d),
        day: d.getDate(),
        month: d.getMonth() + 1,
        weekdayIdx: i,
      };
    });
  }, [cursorParsed]);

  const selectedDayItems = useMemo(
    () => filteredItems.filter((it) => occursOnDate(it, selectedDate)),
    [filteredItems, selectedDate]
  );

  const upcomingItems = useMemo(() => {
    const horizonEnd = addDays(todayIso, 21);
    return filteredItems
      .filter(
        (it) => it.endDate >= todayIso && it.startDate <= horizonEnd && !it.isDone
      )
      .slice(0, 6);
  }, [filteredItems, todayIso]);

  const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}`;
  const monthStartIso = `${monthPrefix}-01`;
  const monthEndIso = toIsoDate(new Date(viewYear, viewMonth + 1, 0));

  const monthVisibleItems = useMemo(
    () =>
      filteredItems.filter(
        (it) => it.endDate >= monthStartIso && it.startDate <= monthEndIso
      ),
    [filteredItems, monthStartIso, monthEndIso]
  );

  const agendaGroups = useMemo(() => {
    const source = searchQuery.trim() ? filteredItems : monthVisibleItems;
    const map = new Map<string, CalendarDisplayItem[]>();
    for (const item of source) {
      const key =
        item.startDate < monthStartIso && !searchQuery.trim()
          ? monthStartIso
          : item.startDate;
      const arr = map.get(key) ?? [];
      arr.push(item);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredItems, monthVisibleItems, monthStartIso, searchQuery]);

  // Live overlap preview inside Add/Edit Event modal (Switchboard + Agenda principle)
  const formOverlappingItems = useMemo(() => {
    if (!editorOpen || !formStartDate) return [];
    const end =
      formEndDate && formEndDate >= formStartDate ? formEndDate : formStartDate;
    return allItems.filter(
      (it) =>
        it.rawEvent?.id !== editingId &&
        it.startDate <= end &&
        it.endDate >= formStartDate
    );
  }, [editorOpen, formStartDate, formEndDate, allItems, editingId]);

  function jumpToDate(iso: string) {
    setCursorDate(iso);
    setSelectedDate(iso);
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim()) {
      setError(
        lang === "en"
          ? "Please enter an event title."
          : "Vui lòng nhập tên sự kiện."
      );
      return;
    }
    if (!formStartDate) {
      setError(
        lang === "en"
          ? "Please pick a start date."
          : "Vui lòng chọn ngày bắt đầu."
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title: formTitle.trim(),
        category: formCategory,
        start_date: formStartDate,
        end_date:
          formEndDate && formEndDate > formStartDate ? formEndDate : null,
        all_day: formAllDay,
        start_time: formAllDay ? null : formStartTime.trim() || null,
        end_time: formAllDay ? null : formEndTime.trim() || null,
        location: formLocation.trim() || null,
        note: formNote.trim() || null,
        color: formColor || null,
      };
      if (editingId != null) {
        await updateCalendarEvent(editingId, payload);
        toast.success(
          lang === "en" ? "Event updated." : "Đã cập nhật sự kiện."
        );
      } else {
        await createCalendarEvent(payload);
        toast.success(
          lang === "en"
            ? "Event added to calendar."
            : "Đã thêm sự kiện vào lịch."
        );
      }
      setEditorOpen(false);
      setSelectedDate(formStartDate);
      setCursorDate(formStartDate);
      await refreshAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleDone(ev: CalendarEvent) {
    setBusy(true);
    try {
      const updated = await toggleCalendarEventDone(ev.id, !ev.is_done);
      setCustomEvents((prev) =>
        prev.map((x) => (x.id === ev.id ? updated : x))
      );
      setInspectedItem((prev) =>
        prev?.rawEvent?.id === ev.id
          ? { ...prev, isDone: updated.is_done, rawEvent: updated }
          : prev
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEvent(ev: CalendarEvent) {
    setBusy(true);
    setError(null);
    try {
      await deleteCalendarEvent(ev.id);
      setPendingDeleteEvent(null);
      setInspectedItem(null);
      toast.success(lang === "en" ? "Event removed." : "Đã xoá sự kiện.");
      await refreshAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const weekdayLabels =
    lang === "en"
      ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

  const weekRangeLabel = useMemo(() => {
    if (weekDays.length < 7) return "";
    return `${formatDayMonth(weekDays[0].iso)} – ${formatShortDate(weekDays[6].iso)}`;
  }, [weekDays]);

  const activeLayerCount = (showSynced ? 1 : 0) + (showHolidays ? 1 : 0);
  const selectedDayNum = selectedDate.slice(8, 10);

  return (
    <div className="space-y-4">
      <PageHeader
        title={lang === "en" ? "Shop Calendar" : "Lịch vận hành"}
        subtitle={
          lang === "en"
            ? "Shop events, promotions, holidays, and import deliveries in one timeline."
            : "Sự kiện shop, khuyến mãi, ngày lễ và lịch nhập hàng trên một dòng thời gian."
        }
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={jumpToday}
              title={lang === "en" ? "Jump to today (T)" : "Về hôm nay (T)"}
              className="inline-flex h-9 items-center rounded-xl border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Today" : "Hôm nay"}
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(selectedDate)}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{lang === "en" ? "New event" : "Thêm sự kiện"}</span>
            </button>
          </div>
        }
      />

      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Switchboard Bar: Strictly 1 uncluttered row directly above the calendar canvas (zero extra box) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
        {/* Left: Editorial Month/Week Scope + Prev/Next */}
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-border/90 bg-surface p-0.5">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label={lang === "en" ? "Previous period" : "Kỳ trước"}
              title={lang === "en" ? "Previous ([)" : "Kỳ trước ([)"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label={lang === "en" ? "Next period" : "Kỳ sau"}
              title={lang === "en" ? "Next (])" : "Kỳ sau (])"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
            </button>
          </div>

          <h2 className="font-display text-[20px] font-medium tracking-[-0.015em] text-foreground">
            {viewMode === "week"
              ? weekRangeLabel
              : formatMonthTitle(viewYear, viewMonth, lang)}
          </h2>

          <span className="text-xs tabular-nums text-muted">
            · {monthVisibleItems.length} {lang === "en" ? "items" : "mục"}
          </span>
        </div>

        {/* Right: View Switcher + Compact Category Filter Popover + Layers Popover */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filter Popover */}
          <div ref={filterMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setLayersMenuOpen(false);
                setFilterMenuOpen((v) => !v);
              }}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors",
                categoryFilter !== "all"
                  ? "border-accent/45 bg-accent-soft text-accent"
                  : "border-border/90 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
              )}
            >
              {categoryFilter !== "all" ? (
                <span
                  style={{ backgroundColor: CATEGORY_META[categoryFilter].color }}
                  className="h-2 w-2 rounded-full"
                />
              ) : (
                <Filter className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>
                {categoryFilter === "all"
                  ? lang === "en"
                    ? "Category"
                    : "Danh mục"
                  : lang === "en"
                    ? CATEGORY_META[categoryFilter].labelEn
                    : CATEGORY_META[categoryFilter].labelVi}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={2} />
            </button>

            {filterMenuOpen && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-52 overflow-hidden rounded-xl border border-border-strong/90 bg-surface p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("all");
                    setFilterMenuOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                    categoryFilter === "all"
                      ? "bg-accent-soft font-medium text-accent"
                      : "text-foreground hover:bg-surface-hover"
                  )}
                >
                  <span>{lang === "en" ? "All categories" : "Tất cả danh mục"}</span>
                  {categoryFilter === "all" && (
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                </button>
                <div className="my-1 h-px bg-border/80" />
                {ALL_CATEGORIES.map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat);
                        setFilterMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                        active
                          ? "bg-accent-soft font-medium text-accent"
                          : "text-foreground hover:bg-surface-hover"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          style={{ backgroundColor: meta.color }}
                          className="h-2 w-2 rounded-full"
                        />
                        <span>{lang === "en" ? meta.labelEn : meta.labelVi}</span>
                      </span>
                      {active && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {categoryFilter !== "all" && (
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              aria-label={lang === "en" ? "Clear category filter" : "Bỏ lọc danh mục"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border/90 bg-surface text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.85} />
            </button>
          )}

          {/* Synced Data Layers Popover */}
          <div ref={layersMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setFilterMenuOpen(false);
                setLayersMenuOpen((v) => !v);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border/90 bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>
                {lang === "en" ? "Display" : "Hiển thị"}
                <span className="ml-1 tabular-nums text-muted">
                  ({activeLayerCount}/2)
                </span>
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={2} />
            </button>

            {layersMenuOpen && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-68 overflow-hidden rounded-xl border border-border-strong/90 bg-surface p-2.5 shadow-xl">
                {/* Quick Event Card Display Style (synced with Settings -> Appearance) */}
                <div className="mb-2 border-b border-border/80 pb-2.5">
                  <div className="mb-1.5 px-1 text-[11px] font-medium text-muted">
                    {lang === "en" ? "Event display style" : "Kiểu hiển thị sự kiện"}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-border/85 bg-surface-subtle/75 p-0.5 text-[11px]">
                    {(
                      [
                        { id: "compact", label: lang === "en" ? "Compact" : "Gọn" },
                        { id: "stacked", label: lang === "en" ? "Stacked" : "Xếp chồng" },
                        { id: "details", label: lang === "en" ? "Details" : "Chi tiết" },
                      ] as { id: CalendarEventStyle; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updatePrefs({ calendarEventStyle: opt.id })
                        }
                        className={cn(
                          "rounded-md px-2 py-1 text-center font-medium transition-all",
                          eventStyle === opt.id
                            ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/80"
                            : "text-muted hover:text-foreground"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="px-1 py-1 text-[11px] font-medium text-muted">
                  {lang === "en" ? "Auto-synced layers" : "Lớp dữ liệu tự động"}
                </div>
                <button
                  type="button"
                  onClick={toggleLayerSynced}
                  className="mt-0.5 flex w-full items-start justify-between gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-hover"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground">
                      {lang === "en"
                        ? "Import batches & Promos"
                        : "Đợt nhập hàng & Khuyến mãi"}
                    </div>
                    <div className="text-[11px] text-muted">
                      {lang === "en"
                        ? "Order dates, arrivals & active promos"
                        : "Ngày đặt/nhận hàng và lịch khuyến mãi"}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                      showSynced
                        ? "border-accent bg-accent text-white"
                        : "border-border-strong bg-surface"
                    )}
                  >
                    {showSynced && <Check className="h-3 w-3" strokeWidth={2.5} />}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleLayerHolidays}
                  className="flex w-full items-start justify-between gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-hover"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground">
                      {lang === "en"
                        ? "Vietnam holidays & sale days"
                        : "Ngày lễ VN & Siêu sale"}
                    </div>
                    <div className="text-[11px] text-muted">
                      {lang === "en"
                        ? "Tết, 8/3, 20/10, 11.11, Black Friday..."
                        : "Tết, 8/3, 20/10, 11.11, Black Friday..."}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                      showHolidays
                        ? "border-accent bg-accent text-white"
                        : "border-border-strong bg-surface"
                    )}
                  >
                    {showHolidays && (
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    )}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Segmented View Switcher directly above the work area */}
          <div
            role="tablist"
            aria-label={lang === "en" ? "Calendar views" : "Chế độ xem lịch"}
            className="inline-flex h-8 items-center rounded-xl border border-border/90 bg-surface-subtle/80 p-0.5 text-xs"
          >
            {(
              [
                {
                  id: "month",
                  label: lang === "en" ? "Month" : "Tháng",
                  icon: CalendarDays,
                },
                {
                  id: "week",
                  label: lang === "en" ? "Week" : "Tuần",
                  icon: CalendarIcon,
                },
                {
                  id: "agenda",
                  label: lang === "en" ? "Agenda" : "Lịch trình",
                  icon: List,
                },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="tab"
                aria-selected={viewMode === id}
                type="button"
                onClick={() => setViewMode(id)}
                className={cn(
                  "inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 font-medium transition-all",
                  viewMode === id
                    ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/80"
                    : "text-muted hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Stage */}
      {viewMode === "agenda" ? (
        /* EDITORIAL AGENDA / DIARY VIEW */
        <div className="overflow-hidden rounded-2xl border border-border/85 bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-3.5">
            <div className="relative w-full max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                strokeWidth={1.75}
              />
              <Input
                uiSize="sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === "en"
                    ? "Search events, channels, notes..."
                    : "Tìm sự kiện, kênh bán, ghi chú..."
                }
                className="pl-8"
              />
            </div>
            <span className="text-xs text-muted">
              {searchQuery.trim()
                ? lang === "en"
                  ? `${filteredItems.length} matching item(s)`
                  : `${filteredItems.length} mục khớp`
                : formatMonthTitle(viewYear, viewMonth, lang)}
            </span>
          </div>

          {loading ? (
            <div className="py-14 text-center text-xs text-muted">
              {lang === "en"
                ? "Loading calendar..."
                : "Đang tải lịch vận hành..."}
            </div>
          ) : agendaGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-center">
              <CalendarDays
                className="h-8 w-8 text-muted/60"
                strokeWidth={1.4}
              />
              <p className="font-display text-sm font-medium text-foreground">
                {lang === "en"
                  ? "No events scheduled in this period"
                  : "Chưa có sự kiện nào trong khoảng thời gian này"}
              </p>
              <button
                type="button"
                onClick={() => openCreateModal(selectedDate)}
                className="btn-accent mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>
                  {lang === "en" ? "Create event" : "Thêm sự kiện đầu tiên"}
                </span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-border/75">
              {agendaGroups.map(([dateIso, items]) => {
                const isToday = dateIso === todayIso;
                return (
                  <div
                    key={dateIso}
                    className={cn(
                      "grid grid-cols-1 gap-3 md:grid-cols-12",
                      isCompact ? "px-4 py-2.5" : "px-5 py-4"
                    )}
                  >
                    <div className="md:col-span-3">
                      <button
                        type="button"
                        onClick={() => {
                          jumpToDate(dateIso);
                          setViewMode("month");
                        }}
                        className="group flex items-baseline gap-2.5 text-left"
                      >
                        <span
                          className={cn(
                            "font-display text-2xl font-medium tabular-nums group-hover:text-accent",
                            isToday ? "text-accent" : "text-foreground"
                          )}
                        >
                          {dateIso.slice(8, 10)}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                            <span>{getWeekdayName(dateIso, lang)}</span>
                            {isToday && (
                              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                                {lang === "en" ? "Today" : "Hôm nay"}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted">
                            {formatMonthYear(dateIso, lang)}
                          </div>
                        </div>
                      </button>
                    </div>

                    <div className="divide-y divide-border/60 md:col-span-9">
                      {items.map((it) => (
                        <div
                          key={it.key}
                          onClick={() => setInspectedItem(it)}
                          className={cn(
                            "group -mx-2 flex cursor-pointer items-start justify-between gap-3 rounded-lg px-2 transition-colors first:pt-0 last:pb-0 hover:bg-surface-hover/40",
                            isCompact ? "py-1.5" : "py-2.5"
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span
                              style={{ backgroundColor: it.color }}
                              className="mt-1 h-4 w-[3px] shrink-0 rounded-full"
                            />
                            {it.rawEvent && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleDone(it.rawEvent!);
                                }}
                                aria-label="Toggle completed"
                                className="mt-0.5 shrink-0 text-muted hover:text-accent"
                              >
                                {it.isDone ? (
                                  <CheckCircle2
                                    className="h-4 w-4 text-emerald-600"
                                    strokeWidth={2}
                                  />
                                ) : (
                                  <Circle className="h-4 w-4" strokeWidth={1.75} />
                                )}
                              </button>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={cn(
                                    "text-[13.5px] font-medium text-foreground",
                                    it.isDone && "line-through opacity-55"
                                  )}
                                >
                                  {it.title}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-surface-subtle/60 px-2 py-0.5 text-[10.5px] font-medium text-subtle">
                                  <span
                                    style={{ backgroundColor: it.color }}
                                    className="h-1.5 w-1.5 rounded-full"
                                  />
                                  {it.badgeText ??
                                    (lang === "en"
                                      ? CATEGORY_META[it.category].labelEn
                                      : CATEGORY_META[it.category].labelVi)}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11.5px] text-muted">
                                {it.endDate > it.startDate && (
                                  <span className="tabular-nums">
                                    {formatDayMonth(it.startDate)} →{" "}
                                    {formatDayMonth(it.endDate)}
                                  </span>
                                )}
                                {!it.allDay && it.startTime && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="h-3 w-3" strokeWidth={1.75} />
                                    {it.startTime}
                                    {it.endTime ? ` – ${it.endTime}` : ""}
                                  </span>
                                )}
                                {it.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-3 w-3" strokeWidth={1.75} />
                                    {it.location}
                                  </span>
                                )}
                              </div>
                              {it.note && (
                                <p className="mt-1 line-clamp-1 text-xs text-subtle">
                                  {it.note}
                                </p>
                              )}
                            </div>
                          </div>

                          {it.rawEvent && (
                            <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(it.rawEvent!);
                                }}
                                aria-label="Edit"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-foreground"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDeleteEvent(it.rawEvent!);
                                }}
                                aria-label="Delete"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-rose-500/10 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* TWO-PANE PARISIAN STUDIO LAYOUT: Fluid Calendar Canvas + Fixed 316px Desk-Diary Day Panel */
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_316px]">
          {/* LEFT MAIN STAGE: Month (with solid opaque spanning ribbons!) or Week Grid */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-border/85 bg-surface">
            {viewMode === "month" ? (
              <div>
                {/* Weekday headers */}
                <div className="grid grid-cols-7 border-b border-border/80 bg-surface-subtle/50">
                  {weekdayLabels.map((lbl, idx) => (
                    <div
                      key={lbl}
                      className={cn(
                        "px-2 text-center text-[11px] font-medium tracking-wide",
                        isCompact ? "py-1.5" : "py-2",
                        idx >= 5 ? "text-accent" : "text-muted"
                      )}
                    >
                      {lbl}
                    </div>
                  ))}
                </div>

                {/* Spanning Week Rows (Apple Calendar Compact / Stacked / Details + Density) */}
                <div className="divide-y divide-border/75">
                  {monthWeeks.map((weekCells, wIdx) => {
                    const { visibleSegments, overflowByCol } =
                      monthWeekLayouts[wIdx];
                    const hasOverflow = overflowByCol.some((n) => n > 0);
                    const rowMinHeightCls =
                      eventStyle === "details"
                        ? isCompact
                          ? "min-h-[146px]"
                          : "min-h-[168px]"
                        : eventStyle === "compact"
                          ? isCompact
                            ? "min-h-[66px]"
                            : "min-h-[80px]"
                          : isCompact
                            ? "min-h-[106px]"
                            : "min-h-[124px]";

                    return (
                      <div
                        key={weekCells[0].iso}
                        className={cn("relative", rowMinHeightCls)}
                      >
                        {/* Layer 1: 7-column Day Cell Background & Date Numbers */}
                        <div
                          className={cn(
                            "grid grid-cols-7 divide-x divide-border/70",
                            rowMinHeightCls
                          )}
                        >
                          {weekCells.map((cell) => {
                            const isToday = cell.iso === todayIso;
                            const isSelected = cell.iso === selectedDate;
                            const cellDots =
                              eventStyle === "compact"
                                ? filteredItems.filter((it) =>
                                    occursOnDate(it, cell.iso)
                                  )
                                : [];
                            return (
                              <div
                                key={cell.iso}
                                onClick={() => setSelectedDate(cell.iso)}
                                onDoubleClick={() => openCreateModal(cell.iso)}
                                title={
                                  eventStyle === "compact" && cellDots.length > 0
                                    ? cellDots.map((x) => x.title).join("\n")
                                    : undefined
                                }
                                className={cn(
                                  "group relative flex cursor-pointer flex-col transition-colors",
                                  isCompact
                                    ? "px-1.5 pt-2 pb-1.5"
                                    : "px-2 pt-2.5 pb-2",
                                  !cell.inMonth && "bg-surface-subtle/35",
                                  cell.inMonth &&
                                    "bg-surface hover:bg-surface-hover/40",
                                  isSelected &&
                                    "bg-surface-subtle/65 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-accent"
                                )}
                              >
                                <div
                                  className={cn(
                                    "flex items-center",
                                    eventStyle === "compact"
                                      ? "justify-center"
                                      : "justify-between"
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "inline-flex items-center justify-center rounded-full px-1 tabular-nums",
                                      isCompact
                                        ? "h-5 min-w-5 text-[11px]"
                                        : "h-6 min-w-6 text-xs",
                                      isToday
                                        ? "bg-foreground font-semibold text-surface"
                                        : isSelected
                                          ? "bg-accent-soft font-semibold text-accent ring-1 ring-accent/40"
                                          : cell.inMonth
                                            ? "font-medium text-foreground"
                                            : "text-muted/55"
                                    )}
                                  >
                                    {cell.day}
                                  </span>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDate(cell.iso);
                                      openCreateModal(cell.iso);
                                    }}
                                    title={
                                      lang === "en"
                                        ? `Add event on ${formatShortDate(cell.iso)}`
                                        : `Thêm sự kiện ngày ${formatShortDate(cell.iso)}`
                                    }
                                    className={cn(
                                      "inline-flex h-5 w-5 items-center justify-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface hover:text-accent group-hover:opacity-100",
                                      eventStyle === "compact" &&
                                        "absolute right-1.5 top-1.5"
                                    )}
                                  >
                                    <Plus className="h-3 w-3" strokeWidth={2} />
                                  </button>
                                </div>

                                {/* Apple Calendar Compact Mode: centered colored event dots */}
                                {eventStyle === "compact" && cellDots.length > 0 && (
                                  <div className="mt-2 flex flex-wrap items-center justify-center gap-1">
                                    {cellDots.slice(0, 5).map((dotItem) => (
                                      <span
                                        key={`${cell.iso}-${dotItem.key}`}
                                        style={{ backgroundColor: dotItem.color }}
                                        className={cn(
                                          "h-[7px] w-[7px] rounded-full",
                                          dotItem.isDone && "opacity-35"
                                        )}
                                      />
                                    ))}
                                    {cellDots.length > 5 && (
                                      <span className="text-[9.5px] font-medium tabular-nums text-muted">
                                        +{cellDots.length - 5}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Layer 2: Solid Opaque Stacked Bars / Detailed Cards (hidden in Compact dot mode) */}
                        {eventStyle !== "compact" && (
                        <div
                          className={cn(
                            "pointer-events-none absolute inset-x-0 z-10 px-1",
                            isCompact ? "top-[31px]" : "top-[36px]"
                          )}
                        >
                          <div
                            className={cn(
                              "grid grid-cols-7 gap-x-1",
                              eventStyle === "details"
                                ? isCompact
                                  ? "gap-y-[3px]"
                                  : "gap-y-[4px]"
                                : isCompact
                                  ? "gap-y-[2px]"
                                  : "gap-y-[3px]"
                            )}
                          >
                            {visibleSegments.map((seg) => {
                              const {
                                item,
                                startCol,
                                span,
                                lane,
                                continuesLeft,
                                continuesRight,
                              } = seg;
                              const toneCls = item.isDone
                                ? "bg-surface-subtle text-muted line-through"
                                : getOpaqueToneClass(item.color, item.category);

                              const detailSubtext =
                                eventStyle === "details"
                                  ? [
                                      !item.allDay && item.startTime
                                        ? `${item.startTime}${item.endTime ? `–${item.endTime}` : ""}`
                                        : item.badgeText ??
                                          (lang === "en" ? "All day" : "Cả ngày"),
                                      item.location ||
                                        (span > 1 ? item.note : null),
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")
                                  : "";

                              return (
                                <button
                                  key={`${weekCells[0].iso}-${item.key}-${startCol}`}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDate(weekCells[startCol].iso);
                                    setInspectedItem(item);
                                  }}
                                  style={{
                                    gridColumn: `${startCol + 1} / span ${span}`,
                                    gridRow: lane + 1,
                                  }}
                                  title={item.title}
                                  className={cn(
                                    "pointer-events-auto relative overflow-hidden text-left transition-[filter] hover:brightness-95 dark:hover:brightness-110",
                                    eventStyle === "details"
                                      ? cn(
                                          "flex flex-col justify-center px-2 py-0.5 leading-tight",
                                          isCompact ? "h-[30px]" : "h-[34px]"
                                        )
                                      : cn(
                                          "flex items-center px-2 leading-none",
                                          isCompact
                                            ? "h-[18px] text-[10.5px]"
                                            : "h-[20px] text-[11px]"
                                        ),
                                    toneCls,
                                    continuesLeft
                                      ? "-ml-1 rounded-l-none pl-2"
                                      : "rounded-l-[5px]",
                                    continuesRight
                                      ? "-mr-1 rounded-r-none pr-2"
                                      : "rounded-r-[5px]"
                                  )}
                                >
                                  {!continuesLeft && (
                                    <span
                                      style={{ backgroundColor: item.color }}
                                      className="absolute inset-y-0 left-0 w-[3px]"
                                    />
                                  )}

                                  {eventStyle === "details" ? (
                                    <>
                                      <span
                                        className={cn(
                                          "truncate text-[11px] font-medium",
                                          !continuesLeft && "pl-0.5"
                                        )}
                                      >
                                        {item.title}
                                      </span>
                                      {detailSubtext && !continuesLeft && (
                                        <span className="truncate pl-0.5 text-[9.5px] opacity-75">
                                          {detailSubtext}
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    /* Apple Calendar Stacked: clean colored bar with title only (no timestamp clutter) */
                                    <span
                                      className={cn(
                                        "truncate font-medium",
                                        !continuesLeft && "pl-0.5"
                                      )}
                                    >
                                      {item.title}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {/* Layer 3: Subtle Per-Day Overflow Indicator */}
                          {hasOverflow && (
                            <div className="mt-[2px] grid grid-cols-7 gap-x-1">
                              {overflowByCol.map((count, colIdx) => (
                                <div key={colIdx} className="px-1">
                                  {count > 0 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedDate(weekCells[colIdx].iso);
                                      }}
                                      className="pointer-events-auto text-[10px] font-medium text-accent hover:underline"
                                    >
                                      +{count} {lang === "en" ? "more" : "khác"}
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Quiet Editorial Legend Footer */}
                <div className="flex items-center justify-between gap-3 border-t border-border/80 bg-surface-subtle/30 px-4 py-2.5 text-[11px] text-muted">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                    {ALL_CATEGORIES.map((cat) => {
                      const meta = CATEGORY_META[cat];
                      const active = categoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setCategoryFilter((prev) =>
                              prev === cat ? "all" : cat
                            )
                          }
                          className={cn(
                            "inline-flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-foreground",
                            active && "font-medium text-foreground underline underline-offset-4"
                          )}
                        >
                          <span
                            style={{ backgroundColor: meta.color }}
                            className="h-2 w-2 rounded-full"
                          />
                          <span>{lang === "en" ? meta.labelEn : meta.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="hidden shrink-0 whitespace-nowrap text-[10.5px] text-muted/85 2xl:inline">
                    {lang === "en"
                      ? "Double-click day to add · N new"
                      : "Nhấp đúp ngày để thêm · N tạo mới"}
                  </span>
                </div>
              </div>
            ) : (
              /* WEEK PLANNER VIEW (7 full studio columns) */
              <div className="grid grid-cols-1 divide-y divide-border/75 md:grid-cols-7 md:divide-x md:divide-y-0">
                {weekDays.map((wd) => {
                  const dayItems = filteredItems.filter((it) =>
                    occursOnDate(it, wd.iso)
                  );
                  const isToday = wd.iso === todayIso;
                  const isSelected = wd.iso === selectedDate;
                  return (
                    <div
                      key={wd.iso}
                      onClick={() => setSelectedDate(wd.iso)}
                      className={cn(
                        "flex cursor-pointer flex-col transition-colors",
                        isCompact ? "min-h-[380px]" : "min-h-[460px]",
                        isSelected && "bg-accent-soft/50"
                      )}
                    >
                      <div className="border-b border-border/75 bg-surface-subtle/45 px-3 py-2.5 text-center">
                        <div className="text-[11px] font-medium text-muted">
                          {weekdayLabels[wd.weekdayIdx]}
                        </div>
                        <div className="mt-1 flex items-center justify-center">
                          <span
                            className={cn(
                              "inline-flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums",
                              isToday
                                ? "bg-foreground font-semibold text-surface"
                                : isSelected
                                  ? "font-semibold text-accent"
                                  : "font-medium text-foreground"
                            )}
                          >
                            {wd.day}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col gap-1.5 p-2">
                        {dayItems.length === 0 ? (
                          <span className="py-5 text-center text-[11px] text-muted/55">
                            —
                          </span>
                        ) : (
                          dayItems.map((it) => {
                            const toneCls = it.isDone
                              ? "bg-surface-subtle text-muted line-through"
                              : getOpaqueToneClass(it.color, it.category);
                            return (
                              <button
                                key={`${wd.iso}-${it.key}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDate(wd.iso);
                                  setInspectedItem(it);
                                }}
                                className={cn(
                                  "relative overflow-hidden rounded-lg px-2.5 py-1.5 text-left transition-[filter] hover:brightness-95 dark:hover:brightness-110",
                                  toneCls
                                )}
                              >
                                <span
                                  style={{ backgroundColor: it.color }}
                                  className="absolute inset-y-0 left-0 w-[3px]"
                                />
                                {!it.allDay && it.startTime && (
                                  <div className="pl-1 text-[10px] font-medium tabular-nums opacity-75">
                                    {it.startTime}
                                    {it.endTime ? ` – ${it.endTime}` : ""}
                                  </div>
                                )}
                                <div className="pl-1 text-xs font-medium leading-snug">
                                  {it.title}
                                </div>
                                {it.location && (
                                  <div className="mt-0.5 truncate pl-1 text-[10.5px] opacity-75">
                                    {it.location}
                                  </div>
                                )}
                              </button>
                            );
                          })
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(wd.iso);
                            openCreateModal(wd.iso);
                          }}
                          className="mt-auto inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-dashed border-border/80 text-[11px] text-muted transition-colors hover:border-accent hover:text-accent"
                        >
                          <Plus className="h-3 w-3" strokeWidth={2} />
                          <span>{lang === "en" ? "Add" : "Thêm"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT SIDE PANEL: Parisian Desk-Diary Day Inspector (Zero nested cards, pure hairlines!) */}
          <aside className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/85 bg-surface">
            {/* Editorial Date Masthead (no duplicate date!) */}
            <div
              className={cn(
                "flex items-center justify-between gap-2.5 border-b border-border/80",
                isCompact ? "px-3.5 py-2.5" : "px-4 py-3.5"
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    "font-display font-medium leading-none tabular-nums text-foreground",
                    isCompact ? "text-[26px]" : "text-[30px]"
                  )}
                >
                  {selectedDayNum}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="whitespace-nowrap text-[13px] font-medium text-foreground">
                      {getWeekdayName(selectedDate, lang)}
                    </span>
                    {selectedDate === todayIso && (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                        {lang === "en" ? "Today" : "Hôm nay"}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11.5px] text-muted">
                    {formatMonthYear(selectedDate, lang)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openCreateModal(selectedDate)}
                title={
                  lang === "en"
                    ? "Add event to selected day"
                    : "Thêm sự kiện vào ngày này"
                }
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-border-strong/90 bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:border-accent hover:text-accent"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{lang === "en" ? "Add" : "Thêm"}</span>
              </button>
            </div>

            {/* Selected Day Hairline Agenda List */}
            <div className={cn("flex-1", isCompact ? "px-4 py-2" : "px-5 py-3")}>
              {selectedDayItems.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-xs text-muted">
                    {lang === "en"
                      ? "Quiet day — nothing scheduled yet."
                      : "Ngày trống lịch — chưa có sự kiện nào."}
                  </p>
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDate)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>
                      {lang === "en"
                        ? "Add event or reminder"
                        : "Thêm sự kiện hoặc nhắc việc"}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-border/70">
                  {selectedDayItems.map((it) => (
                    <div
                      key={`side-${it.key}`}
                      onClick={() => setInspectedItem(it)}
                      className={cn(
                        "group -mx-2 cursor-pointer rounded-xl px-2 transition-colors hover:bg-surface-hover/55",
                        isCompact ? "py-2" : "py-3"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          {/* Crisp vertical color bar (rounded-full, never distorted!) */}
                          <span
                            style={{ backgroundColor: it.color }}
                            className="mt-1 h-4 w-[3px] shrink-0 rounded-full"
                          />
                          <div className="min-w-0">
                            <div className="flex items-start gap-1.5">
                              {it.rawEvent && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleToggleDone(it.rawEvent!);
                                  }}
                                  aria-label="Toggle completed"
                                  className="mt-0.5 shrink-0 text-muted hover:text-accent"
                                >
                                  {it.isDone ? (
                                    <CheckCircle2
                                      className="h-3.5 w-3.5 text-emerald-600"
                                      strokeWidth={2}
                                    />
                                  ) : (
                                    <Circle className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  )}
                                </button>
                              )}
                              <span
                                className={cn(
                                  "text-[13px] font-medium leading-snug text-foreground",
                                  it.isDone && "line-through opacity-55"
                                )}
                              >
                                {it.title}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                              <span className="font-medium text-subtle">
                                {it.badgeText ??
                                  (lang === "en"
                                    ? CATEGORY_META[it.category].labelEn
                                    : CATEGORY_META[it.category].labelVi)}
                              </span>
                              {!it.allDay && it.startTime && (
                                <span className="tabular-nums">
                                  · {it.startTime}
                                  {it.endTime ? `–${it.endTime}` : ""}
                                </span>
                              )}
                              {it.endDate > it.startDate && (
                                <span className="tabular-nums">
                                  · {formatDayMonth(it.startDate)}–
                                  {formatDayMonth(it.endDate)}
                                </span>
                              )}
                            </div>

                            {it.note && (
                              <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-subtle">
                                {it.note}
                              </p>
                            )}

                            {(it.rawBatch || it.rawPromo) && onNavigate && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (it.rawBatch)
                                    onNavigate("batches", "warehouse");
                                  else if (it.rawPromo)
                                    onNavigate("promotions", "catalog");
                                }}
                                className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                              >
                                <span>
                                  {it.rawBatch
                                    ? lang === "en"
                                      ? "Open import batches"
                                      : "Mở đợt nhập hàng"
                                    : lang === "en"
                                      ? "Open promotions"
                                      : "Mở khuyến mãi"}
                                </span>
                                <ArrowUpRight className="h-3 w-3" strokeWidth={2} />
                              </button>
                            )}

                            {it.rawHoliday && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openCreateModal(it.startDate, {
                                    title:
                                      lang === "en"
                                        ? `Campaign: ${it.title}`
                                        : `Kế hoạch ${it.title}`,
                                    category: "promotion",
                                    endDate:
                                      it.endDate > it.startDate
                                        ? it.endDate
                                        : "",
                                    note: it.note ?? "",
                                  });
                                }}
                                className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                              >
                                <Plus className="h-3 w-3" strokeWidth={2} />
                                <span>
                                  {lang === "en"
                                    ? "Plan campaign for this date"
                                    : "Tạo kế hoạch cho dịp này"}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>

                        {it.rawEvent && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(it.rawEvent!);
                            }}
                            aria-label="Edit"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface hover:text-foreground group-hover:opacity-100"
                          >
                            <Pencil className="h-3 w-3" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming 3 Weeks Editorial Footer */}
            <div
              className={cn(
                "border-t border-border/80 bg-surface-subtle/25",
                isCompact ? "px-4 py-3" : "px-5 py-4"
              )}
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-subtle">
                  {lang === "en"
                    ? "Upcoming (21 days)"
                    : "Sắp diễn ra (21 ngày tới)"}
                </span>
                <span className="text-[11px] tabular-nums text-muted">
                  {upcomingItems.length}
                </span>
              </div>
              {upcomingItems.length === 0 ? (
                <p className="text-[11.5px] text-muted">
                  {lang === "en"
                    ? "No upcoming events in the next 3 weeks."
                    : "Chưa có lịch trình nào trong 3 tuần tới."}
                </p>
              ) : (
                <div className="space-y-1">
                  {upcomingItems.map((it) => (
                    <button
                      key={`up-${it.key}`}
                      type="button"
                      onClick={() => jumpToDate(it.startDate)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-hover"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          style={{ backgroundColor: it.color }}
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                        />
                        <span className="truncate text-xs text-foreground">
                          {it.title}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted">
                        {formatDayMonth(it.startDate)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Event Detail Inspector Modal */}
      <Modal
        open={inspectedItem != null}
        onClose={() => setInspectedItem(null)}
        size="sm"
        title={inspectedItem?.title}
        subtitle={
          inspectedItem
            ? inspectedItem.endDate > inspectedItem.startDate
              ? `${formatShortDate(inspectedItem.startDate)} → ${formatShortDate(inspectedItem.endDate)}`
              : formatFullDayLabel(inspectedItem.startDate, lang)
            : undefined
        }
      >
        {inspectedItem && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/85 bg-surface-subtle/70 px-2.5 py-1 text-[11.5px] font-medium text-foreground">
                <span
                  style={{ backgroundColor: inspectedItem.color }}
                  className="h-2 w-2 rounded-full"
                />
                <span>
                  {inspectedItem.badgeText ??
                    (lang === "en"
                      ? CATEGORY_META[inspectedItem.category].labelEn
                      : CATEGORY_META[inspectedItem.category].labelVi)}
                </span>
              </span>

              {!inspectedItem.allDay && inspectedItem.startTime && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-surface-subtle/60 px-2.5 py-1 text-[11.5px] tabular-nums text-subtle">
                  <Clock className="h-3 w-3" strokeWidth={1.75} />
                  {inspectedItem.startTime}
                  {inspectedItem.endTime ? ` – ${inspectedItem.endTime}` : ""}
                </span>
              )}

              {inspectedItem.location && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-surface-subtle/60 px-2.5 py-1 text-[11.5px] text-subtle">
                  <MapPin className="h-3 w-3" strokeWidth={1.75} />
                  {inspectedItem.location}
                </span>
              )}
            </div>

            {inspectedItem.note && (
              <p className="whitespace-pre-wrap rounded-xl border border-border/80 bg-surface-subtle/40 px-3.5 py-3 text-[12.5px] leading-relaxed text-foreground">
                {inspectedItem.note}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-3.5">
              {inspectedItem.rawEvent ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleDone(inspectedItem.rawEvent!)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>
                      {inspectedItem.isDone
                        ? lang === "en"
                          ? "Mark undone"
                          : "Bỏ hoàn thành"
                        : lang === "en"
                          ? "Mark done"
                          : "Đánh dấu xong"}
                    </span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(inspectedItem.rawEvent!)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong/90 bg-surface px-3 text-xs font-medium text-foreground hover:bg-surface-hover"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{lang === "en" ? "Edit" : "Sửa"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDeleteEvent(inspectedItem.rawEvent!)
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{lang === "en" ? "Delete" : "Xoá"}</span>
                    </button>
                  </div>
                </>
              ) : inspectedItem.rawBatch ? (
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
                    <Package className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {lang === "en"
                      ? "Auto-synced from Import Batches"
                      : "Đồng bộ tự động từ Đợt nhập hàng"}
                  </span>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedItem(null);
                        onNavigate("batches", "warehouse");
                      }}
                      className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium"
                    >
                      <span>{lang === "en" ? "Open Batches" : "Mở Đợt nhập"}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  )}
                </div>
              ) : inspectedItem.rawPromo ? (
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
                    <Percent className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {lang === "en"
                      ? "Auto-synced from Promotions"
                      : "Đồng bộ tự động từ Khuyến mãi"}
                  </span>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedItem(null);
                        onNavigate("promotions", "catalog");
                      }}
                      className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium"
                    >
                      <span>
                        {lang === "en" ? "Open Promotions" : "Mở Khuyến mãi"}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  )}
                </div>
              ) : inspectedItem.rawHoliday ? (
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-[11.5px] text-muted">
                    {lang === "en"
                      ? "Built-in boutique calendar milestone"
                      : "Mốc lịch lễ / mùa sale gợi ý"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const h = inspectedItem;
                      setInspectedItem(null);
                      openCreateModal(h.startDate, {
                        title:
                          lang === "en"
                            ? `Campaign: ${h.title}`
                            : `Kế hoạch ${h.title}`,
                        category: "promotion",
                        endDate: h.endDate > h.startDate ? h.endDate : "",
                        note: h.note ?? "",
                      });
                    }}
                    className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>
                      {lang === "en" ? "Plan campaign" : "Tạo kế hoạch"}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Custom Event Modal (with live overlap / conflict preview) */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        size="md"
        title={
          editingId != null
            ? lang === "en"
              ? "Edit calendar event"
              : "Chỉnh sửa sự kiện"
            : lang === "en"
              ? "New calendar event"
              : "Thêm sự kiện vào lịch"
        }
      >
        <form onSubmit={handleSaveEvent} className="space-y-4">
          <div className="flex flex-col gap-1.5 text-xs">
            <label className="font-medium text-subtle">
              {lang === "en" ? "Event title *" : "Tên sự kiện *"}
            </label>
            <Input
              autoFocus
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder={
                lang === "en"
                  ? "e.g., Spring lookbook livestream, Taobao restock order..."
                  : "vd: Livestream BST Xuân, Đặt hàng đợt 7, Flash sale 8/3..."
              }
            />
          </div>

          {/* Visual Category Pills (WCAG AA contrast in Light & Dark) */}
          <div className="flex flex-col gap-1.5 text-xs">
            <label className="font-medium text-subtle">
              {lang === "en" ? "Category" : "Phân loại"}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_CATEGORIES.map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = formCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFormCategory(cat)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border-strong/85 bg-surface text-subtle hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    <span
                      style={{ backgroundColor: meta.color }}
                      className="h-2 w-2 rounded-full"
                    />
                    <span>{lang === "en" ? meta.labelEn : meta.labelVi}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dates using Soft Parisian DateTimePicker (mode="date") */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-medium text-subtle">
                {lang === "en" ? "Start date *" : "Ngày bắt đầu *"}
              </label>
              <DateTimePicker
                mode="date"
                value={formStartDate}
                onChange={(next) => {
                  setFormStartDate(next);
                  if (formEndDate && next && formEndDate < next) {
                    setFormEndDate("");
                  }
                }}
                placeholder={lang === "en" ? "Select date" : "Chọn ngày"}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-medium text-subtle">
                {lang === "en"
                  ? "End date (optional)"
                  : "Ngày kết thúc (tuỳ chọn)"}
              </label>
              <DateTimePicker
                mode="date"
                value={formEndDate}
                onChange={setFormEndDate}
                placeholder={lang === "en" ? "Same day" : "Cùng ngày bắt đầu"}
              />
            </div>
          </div>

          {/* Live Schedule Overlap / Conflict Preview */}
          {formOverlappingItems.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-border/90 bg-surface-subtle/60 px-3 py-2.5 text-[11.5px] text-subtle">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                strokeWidth={1.85}
              />
              <div className="min-w-0">
                <span className="font-medium text-foreground">
                  {lang === "en"
                    ? `${formOverlappingItems.length} item(s) already scheduled in this range:`
                    : `Khoảng ngày này đã có ${formOverlappingItems.length} lịch khác:`}
                </span>{" "}
                <span>
                  {formOverlappingItems
                    .slice(0, 3)
                    .map((x) => x.title)
                    .join(" · ")}
                  {formOverlappingItems.length > 3
                    ? ` (+${formOverlappingItems.length - 3})`
                    : ""}
                </span>
              </div>
            </div>
          )}

          {/* All-day toggle & optional times */}
          <div className="space-y-2.5 rounded-xl border border-border/80 bg-surface-subtle/35 p-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={formAllDay}
                onChange={(e) => setFormAllDay(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border-strong accent-[var(--accent)]"
              />
              <span>{lang === "en" ? "All-day event" : "Sự kiện cả ngày"}</span>
            </label>

            {!formAllDay && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="flex flex-col gap-1 text-xs">
                  <label className="text-[11px] font-medium text-subtle">
                    {lang === "en" ? "Start time" : "Giờ bắt đầu"}
                  </label>
                  <Input
                    uiSize="sm"
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1 text-xs">
                  <label className="text-[11px] font-medium text-subtle">
                    {lang === "en" ? "End time" : "Giờ kết thúc"}
                  </label>
                  <Input
                    uiSize="sm"
                    type="time"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Location + Color swatch */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-medium text-subtle">
                {lang === "en"
                  ? "Channel / Location (optional)"
                  : "Kênh / Địa điểm (tuỳ chọn)"}
              </label>
              <Input
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder={
                  lang === "en"
                    ? "e.g., TikTok Live, Boutique, Taobao"
                    : "vd: TikTok Live, Cửa hàng, Taobao"
                }
              />
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-medium text-subtle">
                {lang === "en" ? "Accent color" : "Màu hiển thị"}
              </label>
              <div className="flex h-9 items-center gap-2 rounded-lg border border-border-strong/90 bg-surface px-2.5">
                <button
                  type="button"
                  onClick={() => setFormColor("")}
                  title={
                    lang === "en"
                      ? "Default by category"
                      : "Mặc định theo phân loại"
                  }
                  className={cn(
                    "rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors",
                    formColor === ""
                      ? "bg-accent-soft text-accent"
                      : "text-muted hover:text-foreground"
                  )}
                >
                  {lang === "en" ? "Auto" : "Tự động"}
                </button>
                <div className="flex items-center gap-1.5">
                  {CURATED_SWATCHES.map((sw) => {
                    const selected = formColor === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => setFormColor(sw.hex)}
                        title={lang === "en" ? sw.labelEn : sw.labelVi}
                        style={{ backgroundColor: sw.hex }}
                        className={cn(
                          "h-4.5 w-4.5 rounded-full transition-transform",
                          selected
                            ? "scale-110 ring-2 ring-foreground/60 ring-offset-2 ring-offset-surface"
                            : "opacity-80 hover:scale-105 hover:opacity-100"
                        )}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="flex flex-col gap-1.5 text-xs">
            <label className="font-medium text-subtle">
              {lang === "en"
                ? "Notes / Preparation"
                : "Ghi chú / Checklist chuẩn bị"}
            </label>
            <textarea
              rows={3}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder={
                lang === "en"
                  ? "Outfits to prepare, voucher codes, supplier reminders..."
                  : "Các mẫu cần chuẩn bị, mã giảm giá, lưu ý cho shop..."
              }
              className="w-full resize-none rounded-lg border border-border-strong/90 bg-surface px-3 py-2 text-xs text-foreground outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border/80 pt-3.5">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle hover:bg-surface-hover hover:text-foreground"
            >
              {lang === "en" ? "Cancel" : "Huỷ"}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span>
                {editingId != null
                  ? lang === "en"
                    ? "Save changes"
                    : "Lưu thay đổi"
                  : lang === "en"
                    ? "Add to calendar"
                    : "Thêm vào lịch"}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDeleteEvent != null}
        onClose={() => setPendingDeleteEvent(null)}
        onConfirm={() => {
          if (pendingDeleteEvent) void handleDeleteEvent(pendingDeleteEvent);
        }}
        busy={busy}
        title={lang === "en" ? "Delete calendar event?" : "Xoá sự kiện này?"}
        description={
          pendingDeleteEvent
            ? lang === "en"
              ? `Remove "${pendingDeleteEvent.title}" from the shop calendar?`
              : `Xoá sự kiện "${pendingDeleteEvent.title}" khỏi lịch vận hành?`
            : undefined
        }
        confirmLabel={lang === "en" ? "Delete" : "Xoá"}
      />
    </div>
  );
}
