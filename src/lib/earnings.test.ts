import { describe, expect, it } from "vitest";
import { monthLabel, summarizeEarnings, type LedgerEntry } from "./earnings";

const e = (id: number, booking_id: number, amount: number | string, created_at: string, paid = false): LedgerEntry => ({
  id, booking_id, amount, created_at, status: paid ? "paid" : "accrued", payout_batch_id: paid ? 1 : null,
});

describe("summarizeEarnings", () => {
  const s = summarizeEarnings([
    e(1, 40, 6, "2026-11-28T10:00:00Z", true),
    e(2, 40, 6, "2026-12-06T19:17:04Z"),
    e(3, 41, "2.27", "2026-12-14T17:00:06Z"),
    e(4, 41, 1.42, "2026-12-14T17:00:07Z"),
  ]);

  it("splits earned into paid and waiting, to the cent", () => {
    expect(s).toMatchObject({ earned: 15.69, paid: 6, waiting: 9.69 });
  });

  it("groups plays by booking, most recent first", () => {
    expect(s.bookings).toEqual([
      { bookingId: 41, plays: 2, earned: 3.69, waiting: 3.69, last: "2026-12-14T17:00:07Z" },
      { bookingId: 40, plays: 2, earned: 12, waiting: 6, last: "2026-12-06T19:17:04Z" },
    ]);
  });

  it("totals each month, newest first", () => {
    expect(s.months).toEqual([{ month: "2026-12", earned: 9.69 }, { month: "2026-11", earned: 6 }]);
    expect(monthLabel("2026-12")).toBe("December 2026");
  });

  it("is all zeros with no plays yet", () => {
    expect(summarizeEarnings([])).toEqual({ earned: 0, paid: 0, waiting: 0, bookings: [], months: [] });
  });
});
