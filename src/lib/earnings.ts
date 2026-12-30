// Owner earnings (backlog #115), worked out from GET /api/broadcaster/ledger. A `credit` entry is
// the owner's share of money earned on a booking (a verified play, or their share of a
// cancellation fee): "accrued" until a payout batch pays it, then "paid". A `carry` entry (BE #55)
// is the fraction of a cent a payout couldn't pay, waiting for the next one: it has no booking and
// isn't new earnings, so it counts only as waiting. `plays` counts entries, so it isn't shown as a
// play count.

export type LedgerEntry = {
  id: number;
  booking_id: number | null;
  kind?: string; // "credit" or "carry" (BE #55)
  amount: number | string;
  status: string;
  payout_batch_id: number | null;
  created_at: string;
};

export type BookingEarnings = { bookingId: number; plays: number; earned: number; waiting: number; last: string };
export type MonthEarnings = { month: string; earned: number };

const cents = (n: number) => Math.round(n * 100) / 100;
const isPaid = (e: LedgerEntry) => e.status === "paid" || e.payout_batch_id != null;

export function summarizeEarnings(entries: LedgerEntry[]) {
  let earned = 0;
  let paid = 0;
  const byBooking = new Map<number, BookingEarnings>();
  const byMonth = new Map<string, number>();
  let waitingCarry = 0;
  for (const e of entries) {
    const amount = Number(e.amount) || 0;
    if (e.kind === "carry" || e.booking_id == null) {
      if (!isPaid(e)) waitingCarry += amount;
      continue;
    }
    earned += amount;
    if (isPaid(e)) paid += amount;
    const b = byBooking.get(e.booking_id) ?? { bookingId: e.booking_id, plays: 0, earned: 0, waiting: 0, last: e.created_at };
    b.plays += 1;
    b.earned += amount;
    if (!isPaid(e)) b.waiting += amount;
    if (e.created_at > b.last) b.last = e.created_at;
    byBooking.set(e.booking_id, b);
    const month = e.created_at.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + amount);
  }
  // Payouts pay whole cents: the fraction left of the credits they mark paid waits in a carry
  // entry, so it's still owed, and what was really paid out is earned minus everything waiting.
  const waiting = earned - paid + waitingCarry;
  return {
    earned: cents(earned),
    paid: cents(earned - waiting),
    waiting: cents(waiting),
    bookings: [...byBooking.values()]
      .map(b => ({ ...b, earned: cents(b.earned), waiting: cents(b.waiting) }))
      .sort((a, b) => b.last.localeCompare(a.last)),
    months: [...byMonth.entries()]
      .map(([month, sum]) => ({ month, earned: cents(sum) }))
      .sort((a, b) => b.month.localeCompare(a.month)),
  };
}

/** "December 2026" from "2026-12". */
export const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
