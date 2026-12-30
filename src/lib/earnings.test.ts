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

  it("counts a payout's carried fraction as waiting, never as earned or as a booking (BE #55)", () => {
    // Two credits of 0.5416666667 were paid out as $1.08; the 0.0033333334 left waits in a carry entry.
    const withCarry = summarizeEarnings([
      e(10, 50, "0.5416666667", "2026-12-20T10:00:00Z", true),
      e(11, 50, "0.5416666667", "2026-12-20T11:00:00Z", true),
      { id: 12, booking_id: null, kind: "carry", amount: "0.0033333334", created_at: "2026-12-21T00:00:00Z", status: "accrued", payout_batch_id: null },
      e(13, 51, 2, "2026-12-22T10:00:00Z"),
    ]);
    expect(withCarry).toMatchObject({ earned: 3.08, paid: 1.08, waiting: 2 });
    expect(withCarry.bookings.map(b => b.bookingId)).toEqual([51, 50]);
    expect(withCarry.months).toEqual([{ month: "2026-12", earned: 3.08 }]);
  });

  it("is all zeros with no plays yet", () => {
    expect(summarizeEarnings([])).toEqual({ earned: 0, paid: 0, waiting: 0, bookings: [], months: [] });
  });
});
