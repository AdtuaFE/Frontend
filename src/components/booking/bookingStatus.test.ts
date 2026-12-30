import { describe, expect, it } from "vitest";
import { advertiserStatus, answerDeadline, hoursLeft, hoursLeftLabel, isReturned } from "./bookingStatus";

const b = (status: string, over = {}) => ({ status, start_date: "2026-11-10", end_date: "2026-11-20", ...over });

describe("advertiserStatus", () => {
  it("reads an approved booking from the dates, not the backend", () => {
    expect(advertiserStatus(b("accepted"), "2026-11-05")).toBe("scheduled");
    expect(advertiserStatus(b("accepted"), "2026-11-10")).toBe("playing");
    expect(advertiserStatus(b("active"), "2026-11-20")).toBe("playing");
    expect(advertiserStatus(b("accepted"), "2026-11-21")).toBe("completed");
  });

  it("maps the other backend statuses", () => {
    expect(advertiserStatus(b("pending"))).toBe("waiting");
    expect(advertiserStatus(b("completed"))).toBe("completed");
    expect(advertiserStatus(b("rejected"))).toBe("declined");
    expect(advertiserStatus(b("cancelled"))).toBe("withdrawn");
    expect(advertiserStatus(b("expired"))).toBe("expired");
  });

  it("calls a cancelled booking Cancelled once it had been approved", () => {
    expect(advertiserStatus(b("cancelled", { accepted_at: "2026-11-05T09:24:00Z" }))).toBe("cancelled");
    // Older approved bookings have no accepted_at, but an advertiser cancel leaves released time slots.
    expect(advertiserStatus(b("cancelled", { booking_slots: [{ status: "released" }, { status: "released" }] }))).toBe("cancelled");
    expect(advertiserStatus(b("cancelled", { accepted_at: null, booking_slots: [{ status: "pending" }] }))).toBe("withdrawn");
    // The broadcaster cancelled after approving: slots read cancelled and an older booking has no
    // accepted_at, but the backend sets cancelled_with_fee for any cancel after approval.
    expect(advertiserStatus(b("cancelled", { cancelled_with_fee: false, booking_slots: [{ status: "cancelled" }] }))).toBe("cancelled");
    expect(advertiserStatus(b("cancelled", { cancelled_with_fee: null }))).toBe("withdrawn");
  });

  it("calls a booking with turned-down slots Not approved", () => {
    expect(advertiserStatus(b("pending", { needs_resolution: true }))).toBe("not_approved");
  });

  it("calls it Not approved as soon as one slot is turned down, even with others still pending", () => {
    expect(advertiserStatus(b("pending", { booking_slots: [{ status: "rejected" }, { status: "pending" }] }))).toBe("not_approved");
    expect(advertiserStatus(b("pending", { booking_slots: [{ status: "pending" }, { status: "approved" }] }))).toBe("waiting");
  });

  it("tells declined, cancelled and withdrawn apart for a cancelled booking", () => {
    // Every slot dropped or moved after a rejection: the backend cancels it, but it was declined.
    expect(advertiserStatus(b("cancelled", { booking_slots: [{ status: "dropped" }, { status: "rescheduled" }] }))).toBe("declined");
    // Approved first: backend #42 fields, or (before #42) every slot still approved.
    expect(advertiserStatus(b("cancelled", { cancelled_with_fee: false, booking_slots: [{ status: "cancelled" }] }))).toBe("cancelled");
    expect(advertiserStatus(b("cancelled", { accepted_at: "2026-11-01T10:00:00Z" }))).toBe("cancelled");
    expect(advertiserStatus(b("cancelled", { booking_slots: [{ status: "approved" }, { status: "approved" }] }))).toBe("cancelled");
    // Pulled back before the broadcaster answered.
    expect(advertiserStatus(b("cancelled", { booking_slots: [{ status: "pending" }] }))).toBe("withdrawn");
  });

  it("knows which endings return the money", () => {
    expect(["declined", "withdrawn", "expired"].every(s => isReturned(s as never))).toBe(true);
    expect(isReturned("completed")).toBe(false);
  });
});

describe("answer deadline", () => {
  it("runs to the end of the second day after the request was sent", () => {
    expect(answerDeadline("2026-11-22T14:10:00Z")).toBe("2026-11-24");
    // 36 hours after sending, on the last evening of day 2, ten hours remain.
    expect(hoursLeft("2026-11-22T14:10:00Z", Date.parse("2026-11-24T14:00:00Z"))).toBe(10);
  });

  it("never goes below zero", () => {
    expect(hoursLeft("2026-11-01T00:00:00Z", Date.parse("2026-12-01T00:00:00Z"))).toBe(0);
  });

  it("tones the label at 24 and 12 hours", () => {
    const sent = "2026-11-22T00:00:00Z"; // deadline ends 2026-11-25T00:00Z
    expect(hoursLeftLabel(sent, Date.parse("2026-11-23T20:00:00Z"))).toEqual({ text: "28 hours left", tone: "neutral" });
    expect(hoursLeftLabel(sent, Date.parse("2026-11-24T06:00:00Z"))).toEqual({ text: "18 hours left", tone: "warning" });
    expect(hoursLeftLabel(sent, Date.parse("2026-11-24T14:00:00Z"))).toEqual({ text: "10 hours left", tone: "danger" });
    expect(hoursLeftLabel(sent, Date.parse("2026-11-24T23:30:00Z")).text).toBe("Under 1 hour left");
  });
});
