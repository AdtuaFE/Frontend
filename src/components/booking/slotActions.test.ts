import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  ago, cancelNotice, daysBetween, feeBreakdown, hoursUntil, inGrace, isConflict, joinNames, previewWentStale, runOnRows,
  slotActivity, startsIn, sumPreviews, timeSlotNames,
} from "./slotActions";

describe("feeBreakdown", () => {
  it("splits a preview before the start date: the broadcaster's part is the fee", () => {
    // Numbers from the local backend: a $180 booking cancelled the day before it starts.
    expect(feeBreakdown({ advertiser_refund: 153.03, broadcaster_credit: 26.97, grace_deadline: null }, 180)).toEqual({
      left: 180, played: 0, fee: 26.97, refund: 153.03, feePct: 15,
    });
  });

  it("shows what already played when the preview covers less than what was booked", () => {
    // Board 8b's playing example: $180 booked, $38.40 played, 30% of the rest kept, $99.12 back.
    expect(feeBreakdown({ advertiser_refund: 99.12, broadcaster_credit: 42.48, grace_deadline: null }, 180)).toEqual({
      left: 141.6, played: 38.4, fee: 42.48, refund: 99.12, feePct: 30,
    });
  });

  it("shows nothing as played before the start date, even when an earlier release left a cent over", () => {
    // Seen on staging: $19.0457 of time slots left after a release, $19.04 back, never played.
    const p = { advertiser_refund: 19.04, broadcaster_credit: 0, grace_deadline: null };
    expect(feeBreakdown(p, 19.045714285714286, false)).toEqual({ left: 19.04, played: 0, fee: 0, refund: 19.04, feePct: 0 });
    // With a fee, the rows still add up to what's left.
    expect(feeBreakdown({ ...p, advertiser_refund: 12.7, broadcaster_credit: 6.34 }, 19.045714285714286, false))
      .toEqual({ left: 19.04, played: 0, fee: 6.34, refund: 12.7, feePct: 33 });
  });

  it("is free when the broadcaster keeps nothing, and never shows negative played", () => {
    const b = feeBreakdown({ advertiser_refund: 180, broadcaster_credit: 0, grace_deadline: null }, 179.99);
    expect(b).toMatchObject({ fee: 0, feePct: 0, played: 0, refund: 180 });
  });

  it("doesn't call a rounding leftover played, and the rows still add up", () => {
    // Each part rounds down to $1.00, but together they are the whole $2.01 booking.
    expect(feeBreakdown({ advertiser_refund: 1.0044, broadcaster_credit: 1.0044, grace_deadline: null }, 2.0088)).toEqual({
      left: 2.01, played: 0, fee: 1, refund: 1.01, feePct: 50,
    });
  });

  it("always adds up to the booked value in whole cents", () => {
    for (let i = 0; i < 5000; i++) {
      const booked = ((i * 7919) % 100_003) / 3333;
      const left = booked * (((i * 31) % 101) / 100);
      const fee = left * (((i * 17) % 73) / 72);
      const b = feeBreakdown({ advertiser_refund: left - fee, broadcaster_credit: fee, grace_deadline: null }, booked);
      const c = (n: number) => Math.round(n * 100);
      expect(c(b.played) + c(b.fee) + c(b.refund)).toBe(c(booked));
      expect(c(b.left)).toBe(c(b.fee) + c(b.refund));
      expect(Math.min(b.played, b.fee, b.refund)).toBeGreaterThanOrEqual(0);
      expect(Math.abs(b.refund - (left - fee))).toBeLessThan(0.0151);
    }
  });
});

describe("cancelNotice", () => {
  const free = feeBreakdown({ advertiser_refund: 180, broadcaster_credit: 0, grace_deadline: null }, 180);
  const paid = feeBreakdown({ advertiser_refund: 153.03, broadcaster_credit: 26.97, grace_deadline: null }, 180);

  it("picks the board 8b state", () => {
    expect(cancelNotice(free, { started: false, grace: true, hoursToStart: 30 })).toBe("grace");
    expect(cancelNotice(free, { started: true, grace: true, hoursToStart: -5 })).toBe("grace");
    expect(cancelNotice(free, { started: false, grace: false, hoursToStart: 80 })).toBe("far");
    expect(cancelNotice(paid, { started: false, grace: false, hoursToStart: 30 })).toBe("close");
    expect(cancelNotice(paid, { started: true, grace: false, hoursToStart: -5 })).toBe("playing");
  });

  it("says nothing about notice when a free booking starts within 3 days", () => {
    // A $0 booking is free at any notice, so "more than 3 days before the start date" wouldn't be true.
    expect(cancelNotice(free, { started: false, grace: false, hoursToStart: 30 })).toBeNull();
  });

  it("counts hours to the start date from UTC midnight", () => {
    expect(hoursUntil("2026-12-17", Date.parse("2026-12-14T18:00:00Z"))).toBe(54);
  });
});

describe("isConflict", () => {
  it("is true only for the backend's 409", () => {
    expect(isConflict(new ApiError("The amount changed since you looked", 409))).toBe(true);
    expect(isConflict(new ApiError("Insufficient wallet balance", 400))).toBe(false);
    expect(isConflict(new Error("Network error"))).toBe(false);
  });
});

describe("grace window", () => {
  const p = { grace_deadline: "2026-12-06T23:30:00.000Z" };

  it("is open until the deadline and closed without one", () => {
    expect(inGrace(p, Date.parse("2026-12-06T23:29:00Z"))).toBe(true);
    expect(inGrace(p, Date.parse("2026-12-06T23:30:00Z"))).toBe(false);
    expect(inGrace({ grace_deadline: null })).toBe(false);
  });

  it("marks a preview fetched before the deadline as stale once it passes", () => {
    const before = Date.parse("2026-12-06T23:20:00Z");
    expect(previewWentStale(p, before, Date.parse("2026-12-06T23:25:00Z"))).toBe(false);
    expect(previewWentStale(p, before, Date.parse("2026-12-06T23:31:00Z"))).toBe(true);
    // Fetched after the window closed: those numbers already include the fee.
    expect(previewWentStale(p, Date.parse("2026-12-06T23:40:00Z"), Date.parse("2026-12-06T23:41:00Z"))).toBe(false);
  });
});

describe("sumPreviews", () => {
  it("adds a time slot's weekday rows exactly and keeps the deadline", () => {
    const row = { advertiser_refund: 10.47, broadcaster_credit: 8.73, grace_deadline: "2026-12-05T23:30:20.854Z" };
    expect(sumPreviews([row, row, row, row, row])).toEqual({
      advertiser_refund: 52.35, broadcaster_credit: 43.65, grace_deadline: "2026-12-05T23:30:20.854Z",
    });
    const third = { ...row, advertiser_refund: 1.0044444444 };
    expect(sumPreviews([third, third]).advertiser_refund).toBe(2.0088888888);
    expect(sumPreviews([])).toEqual({ advertiser_refund: 0, broadcaster_credit: 0, grace_deadline: null });
  });
});

describe("runOnRows", () => {
  it("stops at the first failure and says how many went through", async () => {
    const seen: number[] = [];
    const out = await runOnRows([1, 2, 3], async id => {
      seen.push(id);
      if (id === 2) throw new Error("Campaign is paused");
      return id;
    });
    expect(seen).toEqual([1, 2]);
    expect(out).toMatchObject({ results: [1], done: 1, error: "Campaign is paused" });
    expect(out.failure).toBeInstanceOf(Error);
  });
});

describe("wording helpers", () => {
  it("joins time slot names", () => {
    expect(joinNames(["Lunch"])).toBe("Lunch");
    expect(joinNames(["Lunch", "Evenings"])).toBe("Lunch and Evenings");
    expect(joinNames(["Breakfast", "Lunch", "Evenings"])).toBe("Breakfast, Lunch and Evenings");
  });

  it("says how long ago and how soon", () => {
    const now = Date.parse("2026-12-06T18:00:00Z");
    expect(ago("2026-12-06T17:59:30Z", now)).toBe("just now");
    expect(ago("2026-12-06T17:15:00Z", now)).toBe("45 minutes ago");
    expect(ago("2026-12-06T16:00:00Z", now)).toBe("2 hours ago");
    expect(daysBetween("2026-12-06", "2026-12-10")).toBe(4);
    expect(startsIn("2026-12-07", "2026-12-06")).toBe("Starts tomorrow");
    expect(startsIn("2026-12-12", "2026-12-06")).toBe("Starts in 6 days");
    expect(startsIn("2026-12-06", "2026-12-06")).toBe("Starts today");
  });
});

describe("time slot names in sentences", () => {
  it("adds days and hours only when two time slots share a label", () => {
    expect(timeSlotNames([
      { label: "Evening", schedule: "Fri, 3 to 6 PM UTC" },
      { label: "Evening", schedule: "Sun, 6 to 8 PM UTC" },
      { label: "Lunch", schedule: "Mon to Fri, 11 AM to 2 PM UTC" },
    ])).toEqual(["Evening (Fri, 3 to 6 PM UTC)", "Evening (Sun, 6 to 8 PM UTC)", "Lunch"]);
    expect(timeSlotNames([{ label: "Lunch", schedule: "" }])).toEqual(["Lunch"]);
  });
});

describe("time slot activity", () => {
  const rows = [
    { name: "Evening (Fri, 3 to 6 PM UTC)", statuses: ["released"], paused: false },
    { name: "Evening (Sun, 6 to 8 PM UTC)", statuses: ["held"], paused: true },
    { name: "Lunch", statuses: ["approved"], paused: false },
  ];
  it("lists releases and pauses on a running booking", () => {
    expect(slotActivity(rows, false)).toEqual(["Evening (Fri, 3 to 6 PM UTC) released", "Ads paused on Evening (Sun, 6 to 8 PM UTC)"]);
  });
  it("lists a release when another day of the time slot was dropped or moved before", () => {
    const slot = (statuses: string[]) => slotActivity([{ name: "Evening", statuses, paused: false }], false);
    expect(slot(["released", "dropped"])).toEqual(["Evening released"]);
    expect(slot(["rescheduled", "released"])).toEqual(["Evening released"]);
    expect(slot(["dropped"])).toEqual([]);
    expect(slot(["released", "approved"])).toEqual([]);
  });
  it("doesn't list each released row on a cancelled booking (the cancel released them)", () => {
    const cancelled = rows.map(r => ({ ...r, statuses: ["released"], paused: false }));
    expect(slotActivity(cancelled, true)).toEqual([]);
  });
});
