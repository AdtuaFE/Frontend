// The API stores one slot per weekday, so "Lunch, Mon to Fri, 11 AM to 2 PM" is five rows. These
// helpers fold rows that belong to the same time slot into one entry with its days.

import { daysLabel, timeLabel } from "./bookingFlow";

type SlotTimes = { label: string; day_of_week: number; start_time: string; end_time: string; screen_id?: number };

export type TimeGroup<T> = {
  key: string;
  /** "Lunch", or "Slot 12" while the slot's details are unknown. */
  label: string;
  /** Weekdays, 1 = Monday. Empty while the slot's details are unknown. */
  days: number[];
  start: string;
  end: string;
  screenId: number | null;
  /** The rows behind it, by weekday. */
  items: T[];
};

/**
 * Groups rows by screen, label and hours, in order of start time. `split` keeps rows apart that
 * differ in something else the person needs to see, like plays a day.
 */
export function groupByTime<T extends { slot_id: number }>(
  rows: T[],
  slotOf: (slotId: number) => SlotTimes | undefined,
  split: (row: T) => string | number = () => "",
): TimeGroup<T>[] {
  const map = new Map<string, TimeGroup<T>>();
  for (const row of rows) {
    const s = slotOf(row.slot_id);
    const key = s
      ? [s.screen_id ?? "", s.label, s.start_time.slice(0, 5), s.end_time.slice(0, 5), split(row)].join("|")
      : `#${row.slot_id}`;
    const g = map.get(key) ?? {
      key, label: s?.label ?? `Slot ${row.slot_id}`, days: [], start: s?.start_time ?? "", end: s?.end_time ?? "",
      screenId: s?.screen_id ?? null, items: [],
    };
    g.items.push(row);
    if (s && !g.days.includes(s.day_of_week)) g.days.push(s.day_of_week);
    map.set(key, g);
  }
  const day = (row: T) => slotOf(row.slot_id)?.day_of_week ?? 0;
  return [...map.values()]
    .map(g => ({ ...g, days: g.days.sort((a, b) => a - b), items: g.items.sort((a, b) => day(a) - day(b)) }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label) || (a.days[0] ?? 0) - (b.days[0] ?? 0));
}

/** "Mon to Fri, 11 AM to 2 PM UTC", or "" while the slot's details are unknown. */
export const timeGroupSchedule = (g: TimeGroup<unknown>) => (g.days.length ? `${daysLabel(g.days)}, ${timeLabel(g.start, g.end)}` : "");

/** "Lunch (Mon to Fri, 11 AM to 2 PM UTC)" for use inside a sentence. */
export const timeGroupName = (g: TimeGroup<unknown>) => (g.days.length ? `${g.label} (${timeGroupSchedule(g)})` : g.label);
