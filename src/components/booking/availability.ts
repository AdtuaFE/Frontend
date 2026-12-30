// How full a screen's time slots are on each date, for the date picker and the time slot rows.
//
// The server's price check stays the last word. This only marks full dates and slots early, so
// anything still loading, failed or unknown counts as "not marked", never as "full".

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { spotsFor } from "@/lib/creative";
import { addDays, datesBetween, fmtDay, type DraftPick, type SlotGroup } from "./bookingFlow";

type AvailabilityResponse = {
  slots: { id: number; capacity_spots: number; dates: { date: string; spots_left: number }[] }[];
};

type Room = { left: number; capacity: number };
/** Slot id → date → room. Holds only the dates a slot runs on. */
export type RoomMap = Map<number, Map<string, Room>>;

export const AVAILABILITY_KEY = "screen-availability";

/** "yyyy-mm" of every month the dates touch. */
export function monthsBetween(start: string, end: string): string[] {
  return [...new Set(datesBetween(start, end).map(d => d.slice(0, 7)))];
}

export function monthSpan(month: string): { from: string; to: string } {
  const from = `${month}-01`;
  const next = addDays(from, 31).slice(0, 7);
  return { from, to: addDays(`${next}-01`, -1) };
}

export function roomMap(months: (AvailabilityResponse | undefined)[]): RoomMap {
  const map: RoomMap = new Map();
  for (const s of months.flatMap(m => m?.slots ?? [])) {
    const dates = map.get(s.id) ?? new Map<string, Room>();
    for (const d of s.dates) dates.set(d.date, { left: d.spots_left, capacity: s.capacity_spots });
    map.set(s.id, dates);
  }
  return map;
}

/**
 * With time slots picked, a date is full when any of them that runs that day can't fit its plays.
 * With none picked, it's full when no time slot that day has a spot left.
 */
export function isDateFull(room: RoomMap, groups: SlotGroup[], picks: DraftPick[], adSeconds: number, date: string): boolean {
  const roomOn = (g: SlotGroup) => g.slots.flatMap(s => room.get(s.id)?.get(date) ?? []);
  if (picks.length) {
    return picks.some(p => {
      const g = groups.find(x => x.key === p.key);
      return !!g && roomOn(g).some(r => r.left < p.plays * spotsFor(adSeconds));
    });
  }
  const all = groups.flatMap(roomOn);
  return all.length > 0 && all.every(r => r.left <= 0);
}

/**
 * How booked one time slot is across the dates: a whole percent, plus the dates with no spot left.
 * 100 only when nothing is left and 0 only when nothing is booked. Null when it doesn't run then.
 */
export function groupFill(room: RoomMap, g: SlotGroup, start: string, end: string): { pct: number; full: boolean; fullDates: string[] } | null {
  let left = 0;
  let capacity = 0;
  const fullDates: string[] = [];
  for (const d of datesBetween(start, end)) {
    const on = g.slots.flatMap(s => room.get(s.id)?.get(d) ?? []);
    if (!on.length) continue;
    for (const r of on) { left += r.left; capacity += r.capacity; }
    if (on.every(r => r.left <= 0)) fullDates.push(d);
  }
  if (capacity <= 0) return null;
  if (left <= 0) return { pct: 100, full: true, fullDates };
  const used = capacity - left;
  return { pct: used <= 0 ? 0 : Math.min(99, Math.max(1, Math.round((used / capacity) * 100))), full: false, fullDates };
}

/** "Full on Nov 16" / "Full on 3 days", or null when none are. */
export const fullOnLabel = (dates: string[]) =>
  dates.length === 0 ? null : `Full on ${dates.length === 1 ? fmtDay(dates[0]) : `${dates.length} days`}`;

/** Room on every date of these months, one request a month so paging the calendar reuses them. */
export function useAvailability(spaceId: number, screenId: number, months: string[], enabled = true) {
  const results = useQueries({
    queries: months.map(month => {
      const { from, to } = monthSpan(month);
      return {
        queryKey: [AVAILABILITY_KEY, spaceId, screenId, month],
        queryFn: () => api.get<AvailabilityResponse>(`/api/spaces/${spaceId}/screens/${screenId}/availability?from=${from}&to=${to}`),
        enabled,
        staleTime: 60_000,
        retry: 1,
      };
    }),
  });
  const stamp = months.map((m, i) => `${m}:${results[i]?.dataUpdatedAt ?? 0}`).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `results` is a new array every render; `stamp` changes with its data
  const room = useMemo(() => roomMap(results.map(r => r.data)), [stamp]);
  return {
    room,
    loading: enabled && results.some(r => r.isLoading),
    failed: results.some(r => r.isError && !r.data),
    ready: results.every(r => !!r.data),
  };
}
