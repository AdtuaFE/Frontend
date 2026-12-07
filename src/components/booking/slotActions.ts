// Cancel booking, Pause ads and Release slot (ticket 70, boards 8, 8b and 8c of the booking flow).
// The backend works per screen slot, one per weekday, so a time slot like "Lunch, Mon to Fri"
// is five rows: pausing or releasing it means one call per row, and its preview is their sum.

import { api } from "@/lib/api";

/** What a cancel or release would move right now. Previews write nothing. */
export type MoneyPreview = {
  advertiser_refund: number;
  broadcaster_credit: number;
  /** End of the free window: 6 hours after the broadcaster approved. Null on older bookings. */
  grace_deadline: string | null;
};

export type PauseAction = "hold" | "resume" | "release";

/** The rows a time slot action works on, by the backend's slot status. */
export const PAUSABLE = new Set(["approved"]);
export const RESUMABLE = new Set(["held"]);
export const RELEASABLE = new Set(["approved", "held"]);

export const fetchCancelPreview = (bookingId: number) =>
  api.get<MoneyPreview>(`/api/bookings/${bookingId}/status/cancel-preview`);

export const fetchReleasePreview = (bookingId: number, slotId: number) =>
  api.get<MoneyPreview>(`/api/bookings/${bookingId}/slots/${slotId}/pause/preview?action=release`);

/** `release` (and a `resume` that closes a slot with nothing left) answer with the money moved. */
export const pauseSlot = (bookingId: number, slotId: number, action: PauseAction) =>
  api.post<Partial<MoneyPreview> & Record<string, unknown>>(`/api/bookings/${bookingId}/slots/${slotId}/pause`, { action });

const cents = (n: number) => Math.round(n * 100) / 100;

/** One time slot's preview: the sum of its weekday rows. They share a booking, so one deadline. */
export function sumPreviews(previews: MoneyPreview[]): MoneyPreview {
  return {
    advertiser_refund: cents(previews.reduce((n, p) => n + (Number(p.advertiser_refund) || 0), 0)),
    broadcaster_credit: cents(previews.reduce((n, p) => n + (Number(p.broadcaster_credit) || 0), 0)),
    grace_deadline: previews.find(p => p.grace_deadline)?.grace_deadline ?? null,
  };
}

export type FeeBreakdown = {
  /** Unplayed value being given up: what comes back plus the fee. */
  left: number;
  /** Booked value that already played (or was already settled), so it isn't part of this. */
  played: number;
  fee: number;
  refund: number;
  /** The fee as a share of what's left, rounded. The backend charges per day, so it's a blend. */
  feePct: number;
};

/**
 * Splits a preview into the sheet's rows. The backend sends what goes back to the advertiser and
 * what the broadcaster keeps; together they are everything not yet played, so the broadcaster's
 * part is the fee. `booked` is the value of the time slots being given up.
 */
export function feeBreakdown(p: MoneyPreview, booked: number): FeeBreakdown {
  const refund = cents(Number(p.advertiser_refund) || 0);
  const fee = cents(Number(p.broadcaster_credit) || 0);
  const left = cents(refund + fee);
  const played = Math.max(0, cents(booked - left));
  const feePct = left > 0 ? Math.round((fee / left) * 100) : 0;
  return { left, played, fee, refund, feePct };
}

/** Still inside the free window. */
export const inGrace = (p: Pick<MoneyPreview, "grace_deadline">, now = Date.now()) =>
  !!p.grace_deadline && Date.parse(p.grace_deadline) > now;

/**
 * Which explanation the cancel sheet shows, from board 8b: free in the grace window, free with
 * enough notice, a fee before the start date, or a fee on what's left while it plays.
 */
export type CancelNotice = "grace" | "far" | "close" | "playing";

export function cancelNotice(b: FeeBreakdown, opts: { started: boolean; grace: boolean }): CancelNotice {
  if (b.fee <= 0 && opts.grace) return "grace";
  if (opts.started) return "playing";
  return b.fee > 0 ? "close" : "far";
}

/**
 * A preview shown before the free window closed can't be trusted after it: the real cancel would
 * charge the fee. The sheet refetches instead of confirming when this is true.
 */
export const previewWentStale = (p: Pick<MoneyPreview, "grace_deadline">, fetchedAt: number, now = Date.now()) =>
  !!p.grace_deadline && fetchedAt < Date.parse(p.grace_deadline) && now >= Date.parse(p.grace_deadline);

/** "−$54.00": money that leaves, with a real minus sign. */
export const minus = (s: string) => `−${s}`;

/** "Lunch", "Lunch and Evenings", "Breakfast, Lunch and Evenings". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Dec 6, 6:30 PM" in the viewer's time zone. */
export const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "just now", "45 minutes ago", "2 hours ago". */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Whole days from one ISO date to another; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/** "Starts today", "Starts tomorrow", "Starts in 6 days". */
export function startsIn(start: string, today: string): string {
  const n = daysBetween(today, start);
  if (n <= 0) return "Starts today";
  return n === 1 ? "Starts tomorrow" : `Starts in ${n} days`;
}

/**
 * Runs one action over a time slot's weekday rows in order, so a failure part way leaves a clear
 * count. Returns how many succeeded and the first error, if any.
 */
export async function runOnRows<T>(slotIds: number[], run: (slotId: number) => Promise<T>) {
  const results: T[] = [];
  for (const id of slotIds) {
    try {
      results.push(await run(id));
    } catch (err) {
      return { results, done: results.length, error: err instanceof Error ? err.message : "Something went wrong" };
    }
  }
  return { results, done: results.length, error: null as string | null };
}
