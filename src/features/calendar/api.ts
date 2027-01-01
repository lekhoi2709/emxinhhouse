import { invokeCommand } from "@/lib/tauri";

export type CalendarEventCategory =
  | "shop_event"
  | "promotion"
  | "holiday"
  | "import_order"
  | "restock"
  | "reminder";

export interface CalendarEvent {
  id: number;
  title: string;
  category: CalendarEventCategory;
  start_date: string; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD
  start_time: string | null; // HH:MM
  end_time: string | null; // HH:MM
  all_day: boolean;
  color: string | null;
  location: string | null;
  note: string | null;
  is_done: boolean;
  created_at: string;
  updated_at: string;
}

export interface SaveCalendarEventInput {
  title: string;
  category?: CalendarEventCategory;
  start_date: string;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  all_day?: boolean;
  color?: string | null;
  location?: string | null;
  note?: string | null;
  is_done?: boolean;
}

export const listCalendarEvents = (fromDate?: string, toDate?: string) =>
  invokeCommand<CalendarEvent[]>("list_calendar_events", {
    fromDate: fromDate ?? null,
    toDate: toDate ?? null,
  });

export const createCalendarEvent = (input: SaveCalendarEventInput) =>
  invokeCommand<CalendarEvent>("create_calendar_event", { input });

export const updateCalendarEvent = (id: number, input: SaveCalendarEventInput) =>
  invokeCommand<CalendarEvent>("update_calendar_event", { id, input });

export const toggleCalendarEventDone = (id: number, isDone: boolean) =>
  invokeCommand<CalendarEvent>("toggle_calendar_event_done", { id, isDone });

export const deleteCalendarEvent = (id: number) =>
  invokeCommand<void>("delete_calendar_event", { id });
