// What a booking's status reads as for the advertiser, from the "Badges and statuses" board.
// Playing and Completed aren't backend statuses: an accepted booking reads Scheduled before its
// start date, Playing during its dates and Completed after them.

import { addDays, isoOf } from "./bookingFlow";

export type AdvertiserStatus =
  | "waiting" | "not_approved" | "scheduled" | "playing" | "completed" | "declined" | "withdrawn" | "cancelled" | "expired";

export type StatusTone = "warning" | "brand" | "success" | "neutral" | "danger";

export const STATUS_LOOK: Record<AdvertiserStatus, { label: string; tone: StatusTone }> = {
  waiting: { label: "Waiting", tone: "warning" },
  not_approved: { label: "Not approved", tone: "warning" },
  scheduled: { label: "Scheduled", tone: "brand" },
  playing: { label: "Playing", tone: "success" },
  completed: { label: "Completed", tone: "neutral" },
  declined: { label: "Declined", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

/** The fields the status rules read; both the booking page and the campaign table use them. */
export type StatusInput = {
  status: string;
  start_date: string;
  end_date: string;
  needs_resolution?: boolean;
  accepted_at?: string | null;
  cancelled_with_fee?: boolean | null;
  booking_slots?: { status?: string }[];
};

/** A pending request with a turned-down time slot: the advertiser can drop or move it right away. */
export const hasTurnedDownSlot = (b: StatusInput) =>
  b.status === "pending" && (!!b.needs_resolution || !!b.booking_slots?.some(s => s.status === "rejected"));

/** Slots still part of the booking: dropped and moved ones left it after a rejection. */
const live = (b: StatusInput) => (b.booking_slots ?? []).filter(s => s.status !== "dropped" && s.status !== "rescheduled");

/**
 * Was the booking approved before it was cancelled? cancelled_with_fee and accepted_at come with
 * backend #42; until then, every slot still approved (a broadcaster can cancel an approved booking
 * without touching its slots) gives it away. A pending booking never has every slot approved.
 */
export const wasApproved = (b: StatusInput) =>
  b.cancelled_with_fee != null || !!b.accepted_at ||
  !!b.booking_slots?.some(s => s.status === "released" || s.status === "held") ||
  live(b).length > 0 && live(b).every(s => s.status === "approved");

/**
 * Turned down in full: every slot was rejected and then dropped or moved, after which the backend
 * cancels the booking. Dropped and moved slots only ever come from a rejection.
 */
export const wasDeclined = (b: StatusInput) =>
  !!b.booking_slots?.length && b.booking_slots.every(s => s.status === "dropped" || s.status === "rescheduled");

/** What a cancelled booking reads as. */
export const cancelledStatus = (b: StatusInput): AdvertiserStatus =>
  wasDeclined(b) ? "declined" : wasApproved(b) ? "cancelled" : "withdrawn";

export function advertiserStatus(b: StatusInput, today = isoOf(new Date())): AdvertiserStatus {
  if (hasTurnedDownSlot(b)) return "not_approved";
  switch (b.status) {
    case "pending": return "waiting";
    case "accepted":
    case "active":
      if (today < b.start_date.slice(0, 10)) return "scheduled";
      return today > b.end_date.slice(0, 10) ? "completed" : "playing";
    case "completed": return "completed";
    case "rejected": return "declined";
    case "cancelled": return cancelledStatus(b);
    case "expired": return "expired";
    default: return "waiting";
  }
}

/** Money came back to the wallet. */
export const isReturned = (s: AdvertiserStatus) => s === "declined" || s === "withdrawn" || s === "expired";

/**
 * The last day a broadcaster can answer: the backend keeps a request pending through the end of
 * the second day after it was sent (UTC), then the nightly job expires it.
 */
export const answerDeadline = (createdAt: string) => addDays(createdAt.slice(0, 10), 2);

/** Hours from now to the end of the deadline day, never below zero. */
export function hoursLeft(createdAt: string, now = Date.now()): number {
  const end = new Date(`${addDays(answerDeadline(createdAt), 1)}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((end - now) / 3_600_000));
}

/** "47 hours left" / "Under 1 hour left", toned the way the board says. */
export function hoursLeftLabel(createdAt: string, now = Date.now()): { text: string; tone: StatusTone } {
  const h = hoursLeft(createdAt, now);
  return {
    text: h < 1 ? "Under 1 hour left" : `${h} hour${h === 1 ? "" : "s"} left`,
    tone: h > 24 ? "neutral" : h > 12 ? "warning" : "danger",
  };
}

/**
 * What the owner is told when they decline. The money stays on hold: the advertiser can move the
 * request or drop it, and gets it back when they drop it or the answer window closes.
 */
export const afterDecline = (advertiser: string) => `${advertiser} can pick another time slot or take the money back.`;
