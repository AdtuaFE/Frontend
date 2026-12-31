// Cancel booking, Pause ads and Release slot (ticket 70, boards 8, 8b and 8c of the booking flow).
// The backend works per screen slot, one per weekday, so a time slot like "Lunch, Mon to Fri"
// is five rows: pausing or releasing it means one call per row, and its preview is their sum.

import { api, ApiError } from "@/lib/api";
import { exact, roundCents } from "@/lib/money";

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

/**
 * `release` (and a `resume` that closes a slot with nothing left) answer with the money moved;
 * `hold` and a plain `resume` answer with the booking. A release sends the fee the advertiser was
 * shown, so the backend refuses (409) rather than charge more than that.
 */
export const pauseSlot = (bookingId: number, slotId: number, action: PauseAction, expectedFee?: number) =>
  api.post<Partial<MoneyPreview> & Record<string, unknown>>(`/api/bookings/${bookingId}/slots/${slotId}/pause`, {
    action,
    ...(expectedFee != null && { expected_cancellation_fee: Number(expectedFee) }),
  });

/** Cancels an approved booking. Same guard: a fee higher than the one shown gets a 409 instead. */
export const cancelBooking = (bookingId: number, expectedFee: number) =>
  api.patch(`/api/bookings/${bookingId}/status`, { status: "cancelled", expected_cancellation_fee: Number(expectedFee) });

/** The backend's 409: the fee went up since the preview, or the booking changed meanwhile. Nothing was done. */
export const isConflict = (err: unknown) => err instanceof ApiError && err.status === 409;

/** One time slot's preview: the exact sum of its weekday rows, rounded only when shown. They share a booking, so one deadline. */
export function sumPreviews(previews: MoneyPreview[]): MoneyPreview {
  return {
    advertiser_refund: exact(previews.reduce((n, p) => n + (Number(p.advertiser_refund) || 0), 0)),
    broadcaster_credit: exact(previews.reduce((n, p) => n + (Number(p.broadcaster_credit) || 0), 0)),
    grace_deadline: previews.find(p => p.grace_deadline)?.grace_deadline ?? null,
  };
}

/** Each weekday row's release preview (its fee goes back with that row's release) and their sum. */
export async function fetchGroupReleasePreview(bookingId: number, slotIds: number[]) {
  const rows = await Promise.all(slotIds.map(id => fetchReleasePreview(bookingId, id)));
  const perRow: Record<number, MoneyPreview> = {};
  slotIds.forEach((id, i) => { perRow[id] = rows[i]; });
  return { perRow, total: sumPreviews(rows) };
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
 *
 * The rows are whole cents that add up on screen: played + fee + refund is the booked value to the
 * nearest cent. Under half a cent of difference is rounding, not something that played.
 *
 * Before the start date nothing can have played, so there the preview alone says what's left:
 * `booked` can be a cent higher when the backend rounded an earlier release.
 */
export function feeBreakdown(p: MoneyPreview, bookedValue: number, started = true): FeeBreakdown {
  const rawFee = Number(p.broadcaster_credit) || 0;
  const rawLeft = exact((Number(p.advertiser_refund) || 0) + rawFee);
  const booked = started ? bookedValue : rawLeft;
  const total = roundCents(Math.max(booked, rawLeft));
  const fee = roundCents(rawFee);
  const refund = roundCents(rawLeft - rawFee);
  const feePct = rawLeft > 0 ? Math.round((rawFee / rawLeft) * 100) : 0;
  const played = exact(booked - rawLeft) >= 0.005 ? roundCents(total - fee - refund) : 0;
  if (played > 0) return { left: roundCents(total - played), played, fee, refund, feePct };
  return { left: total, played: 0, fee, refund: roundCents(total - fee), feePct };
}

/** Still inside the free window. */
export const inGrace = (p: Pick<MoneyPreview, "grace_deadline">, now = Date.now()) =>
  !!p.grace_deadline && Date.parse(p.grace_deadline) > now;

/**
 * Which explanation the cancel sheet shows, from board 8b: free in the grace window, free with
 * enough notice, a fee before the start date, or a fee on what's left while it plays.
 */
export type CancelNotice = "grace" | "far" | "close" | "playing";

/** Notice that makes every day free: the backend's fee curve covers the last 72 hours before each day. */
export const FREE_NOTICE_HOURS = 72;

/** Hours from now until a date begins, at UTC midnight like the booking dates. */
export const hoursUntil = (isoDate: string, now = Date.now()) =>
  (Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`) - now) / 3_600_000;

/** Null when no sentence fits, e.g. a free $0 booking that starts in under 3 days. */
export function cancelNotice(b: FeeBreakdown, opts: { started: boolean; grace: boolean; hoursToStart: number }): CancelNotice | null {
  if (b.fee <= 0 && opts.grace) return "grace";
  if (opts.started) return "playing";
  if (b.fee > 0) return "close";
  return opts.hoursToStart >= FREE_NOTICE_HOURS ? "far" : null;
}

/**
 * A preview shown before the free window closed can't be trusted after it: the real cancel would
 * charge the fee. The sheet refetches instead of confirming when this is true.
 */
export const previewWentStale = (p: Pick<MoneyPreview, "grace_deadline">, fetchedAt: number, now = Date.now()) =>
  !!p.grace_deadline && fetchedAt < Date.parse(p.grace_deadline) && now >= Date.parse(p.grace_deadline);

/** "−$54.00": money that leaves, with a real minus sign. */
export const minus = (s: string) => `−${s}`;

/**
 * Names for time slots in a sentence. Two time slots can share a label (the same label on different
 * days or hours), so a repeated label gets its days and hours: "Evening (Fri, 3 to 6 PM UTC)".
 */
export function timeSlotNames(slots: { label: string; schedule: string }[]): string[] {
  const count = new Map<string, number>();
  for (const s of slots) count.set(s.label, (count.get(s.label) ?? 0) + 1);
  return slots.map(s => ((count.get(s.label) ?? 0) > 1 && s.schedule ? `${s.label} (${s.schedule})` : s.label));
}

/**
 * Activity entries for time slots that were released or paused. Neither carries a timestamp, so they
 * have no time. A cancelled booking releases every live row itself, so its rows aren't listed one by
 * one: "Cancelled" already says it, and they'd read as if each was released by hand.
 * Days dropped or moved before the approval don't count: the rest of the time slot was still released.
 */
export function slotActivity(rows: { name: string; statuses: string[]; paused: boolean }[], cancelled: boolean): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const kept = r.statuses.filter(s => s !== "dropped" && s !== "rescheduled");
    if (!cancelled && kept.length > 0 && kept.every(s => s === "released")) out.push(`${r.name} released`);
    else if (r.paused) out.push(`Ads paused on ${r.name}`);
  }
  return out;
}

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
      return { results, done: results.length, error: err instanceof Error ? err.message : "Something went wrong", failure: err };
    }
  }
  return { results, done: results.length, error: null as string | null, failure: null as unknown };
}
