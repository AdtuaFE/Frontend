import { describe, expect, it } from "vitest";
import {
  campaignFormErrors, campaignMoney, campaignRows, daysInclusive, fmtMoney, fmtRange, offerHolds, scheduleNote, spotsPerDay,
  type Booking, type Offer,
} from "./campaignData";

const booking = (id: number, p: Partial<Booking>): Booking => ({
  id, campaign_id: 1, space_id: 1, status: "pending", start_date: "2026-10-06", end_date: "2026-10-15", total_price: 100, ...p,
});
const offer = (id: number, status: Offer["status"]): Offer => ({
  id, campaign_id: 1, broadcaster_id: 2, status, message: null, created_at: "2026-10-01T00:00:00Z",
});
const day = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };

describe("dates", () => {
  it("counts both ends", () => {
    expect(daysInclusive("2026-10-06", "2026-11-02")).toBe(28);
    expect(daysInclusive("2026-10-06", "2026-10-06")).toBe(1);
  });

  it("formats ranges with and without the year", () => {
    expect(fmtRange("2026-10-06", "2026-11-02")).toBe("Oct 6 to Nov 2");
    expect(fmtRange("2027-01-05", "2027-01-05")).toBe("Jan 5");
    expect(fmtRange("2027-01-05", "2027-01-05", true)).toBe("Jan 5, 2027");
    expect(fmtRange("2026-11-20", "2026-12-24", true)).toBe("Nov 20 to Dec 24, 2026");
    expect(fmtRange("2026-12-20", "2027-01-05", true)).toBe("Dec 20, 2026 to Jan 5, 2027");
  });

  it("describes where today sits in the schedule", () => {
    expect(scheduleNote("2026-11-20", "2026-12-24", day("2026-10-25"))).toBe("Starts Nov 20");
    expect(scheduleNote("2026-10-06", "2026-11-02", day("2026-10-17"))).toBe("Day 12 of 28");
    expect(scheduleNote("2026-10-06", "2026-11-02", day("2026-11-03"))).toBe("Ended Nov 2");
  });
});

describe("campaignMoney", () => {
  it("splits the budget into spent, booked, waiting and left", () => {
    const m = campaignMoney(1500, [
      booking(1, { status: "active", start_date: "2026-10-06", end_date: "2026-10-15", total_price: 100 }), // 4 of 10 days ran
      booking(2, { status: "accepted", start_date: "2026-10-20", end_date: "2026-10-29", total_price: 200 }), // not started
      booking(3, { status: "completed", total_price: 50 }),
      booking(4, { status: "pending", total_price: 274 }),
      booking(5, { status: "rejected", total_price: 90 }),
      booking(6, { status: "cancelled", total_price: 60 }),
    ], day("2026-10-10"));
    expect(m).toEqual({ spent: 90, booked: 260, waiting: 274, left: 876 });
  });

  it("adds up to the budget when the parts have fractions of a cent", () => {
    const m = campaignMoney(100, [
      booking(1, { status: "completed", total_price: 10.0044 }),
      booking(2, { status: "accepted", start_date: "2026-10-20", end_date: "2026-10-29", total_price: 10.0044 }),
      booking(3, { status: "pending", total_price: 10.0044 }),
    ], day("2026-10-10"));
    expect(m).toEqual({ spent: 10, booked: 10, waiting: 10, left: 70 });
  });

  it("never shows a negative amount left", () => {
    expect(campaignMoney(100, [booking(1, { status: "pending", total_price: 150 })]).left).toBe(0);
  });
});

describe("campaignRows", () => {
  it("groups offers and bookings into action required, waiting, booked and ended", () => {
    const rows = campaignRows(
      [
        booking(1, { status: "rejected" }),
        booking(2, { status: "pending" }),
        booking(3, { status: "active", start_date: "2026-10-01" }),
        booking(4, { status: "accepted", start_date: "2026-11-01" }),
        booking(5, { status: "completed" }),
        booking(6, { status: "cancelled" }),
        booking(7, { status: "expired" }),
        booking(8, { status: "accepted", start_date: "2026-09-01", end_date: "2026-09-30" }),
        booking(9, { status: "pending", booking_slots: [{ slot_id: 1, daily_playbacks_allocated: 4, status: "rejected" }] }),
        booking(13, { status: "cancelled", cancelled_with_fee: false }),
      ],
      [offer(10, "pending"), offer(11, "accepted"), offer(12, "rejected")],
      day("2026-10-10"),
    );
    expect(rows.waiting.map(r => r.status)).toEqual(["pending"]);
    expect(rows.needs.map(r => r.status)).toEqual(["new_offer", "not_approved"]);
    expect(rows.booked.map(r => r.status)).toEqual(["playing", "scheduled"]);
    expect(rows.ended.map(r => r.status)).toEqual(["declined", "done", "withdrawn", "expired", "done", "cancelled"]);
  });
});

describe("helpers", () => {
  it("formats whole dollars without cents", () => {
    expect(fmtMoney(1500)).toBe("$1,500");
    expect(fmtMoney(1248.5)).toBe("$1,248.50");
  });

  it("adds up spots a day across a booking's slots", () => {
    expect(spotsPerDay(booking(1, { booking_slots: [{ slot_id: 1, daily_playbacks_allocated: 30 }, { slot_id: 2, daily_playbacks_allocated: 10 }] }))).toBe(40);
  });
});

describe("campaignFormErrors", () => {
  const valid = { name: "Fall menu", objective: "", total_budget: "1500", start_date: "2026-11-01", end_date: "2026-11-30", location: "", visibility: "public" as const, ad_type: "image" as const };

  it("passes a complete form", () => {
    expect(campaignFormErrors(valid)).toEqual({});
  });

  it("matches the API's rules", () => {
    expect(campaignFormErrors({ ...valid, name: "  " }).name).toBe("Enter a campaign name");
    expect(campaignFormErrors({ ...valid, total_budget: "" }).total_budget).toBe("Enter a budget");
    expect(campaignFormErrors({ ...valid, total_budget: "0" }).total_budget).toBe("Set a budget above $0");
    expect(campaignFormErrors({ ...valid, start_date: "" }).start_date).toBe("Pick a start date");
    expect(campaignFormErrors({ ...valid, end_date: "2026-11-01" }).end_date).toBe("End date must be after the start date");
  });
});

describe("offerHolds", () => {
  const offer = (id: number, broadcaster_id: number, created_at: string, status: Offer["status"] = "pending"): Offer =>
    ({ id, campaign_id: 1, broadcaster_id, status, message: null, created_at });
  const held = (id: number, broadcaster_id: number, created_at: string, campaign_id = 1): Booking =>
    ({ id, campaign_id, space_id: id, broadcaster_id, status: "offer_pending", start_date: "2026-12-01", end_date: "2026-12-05", total_price: 50, created_at });

  it("takes the held bookings from the same broadcaster on the same campaign", () => {
    const a = offer(1, 7, "2026-11-08T10:00:00.000Z");
    const holds = [held(10, 7, "2026-11-08T10:00:00.400Z"), held(11, 7, "2026-11-08T10:00:00.600Z"), held(12, 8, "2026-11-08T10:00:00.500Z"), held(13, 7, "2026-11-08T10:00:00.500Z", 2)];
    expect(offerHolds(a, [a], holds).map(b => b.id)).toEqual([10, 11]);
  });

  it("splits two pending offers from one broadcaster by when each was made", () => {
    const first = offer(1, 7, "2026-11-08T10:00:00.000Z"), second = offer(2, 7, "2026-11-08T15:00:00.000Z");
    const holds = [held(10, 7, "2026-11-08T10:00:00.300Z"), held(11, 7, "2026-11-08T15:00:00.300Z")];
    expect(offerHolds(first, [first, second], holds).map(b => b.id)).toEqual([10]);
    expect(offerHolds(second, [first, second], holds).map(b => b.id)).toEqual([11]);
  });

  it("ignores bookings that aren't held by an offer", () => {
    const a = offer(1, 7, "2026-11-08T10:00:00.000Z");
    expect(offerHolds(a, [a], [{ ...held(10, 7, "2026-11-08T10:00:00.300Z"), status: "accepted" }])).toEqual([]);
  });
});
