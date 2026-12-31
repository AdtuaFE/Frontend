import { describe, expect, it } from "vitest";
import { approvalCompletesBooking, missingActiveAd } from "./missingAd";

describe("a request whose ad was taken off", () => {
  it("only counts when the request has ads but none is active, like the backend's guard", () => {
    expect(missingActiveAd([{ status: "archived" }])).toBe(true);
    expect(missingActiveAd([{ status: "archived" }, { status: "rejected" }])).toBe(true);
    expect(missingActiveAd([{ status: "archived" }, { status: "active" }])).toBe(false);
    // No ads at all isn't refused by the backend, so it isn't blocked here either.
    expect(missingActiveAd([])).toBe(false);
  });

  it("holds back only the approval that would accept the booking", () => {
    const slots = [{ slot_id: 1, status: "pending" }, { slot_id: 2, status: "pending" }];
    // Another slot still waits, so this approval wouldn't accept the booking yet.
    expect(approvalCompletesBooking(slots, [1])).toBe(false);
    // The other is approved (or approved while paused): this one is the last.
    expect(approvalCompletesBooking([{ slot_id: 1, status: "pending" }, { slot_id: 2, status: "approved" }], [1])).toBe(true);
    expect(approvalCompletesBooking([{ slot_id: 1, status: "pending" }, { slot_id: 2, status: "held" }], [1])).toBe(true);
    // Dropped or moved slots have left the booking and don't count.
    expect(approvalCompletesBooking([{ slot_id: 1, status: "pending" }, { slot_id: 2, status: "dropped" }], [1])).toBe(true);
    // A turned-down slot still waiting for the advertiser keeps the booking from being accepted.
    expect(approvalCompletesBooking([{ slot_id: 1, status: "pending" }, { slot_id: 2, status: "rejected" }], [1])).toBe(false);
    // Several days approved together count as one approval.
    expect(approvalCompletesBooking(slots, [1, 2])).toBe(true);
    // A single-slot request.
    expect(approvalCompletesBooking([{ slot_id: 1, status: "pending" }], [1])).toBe(true);
  });
});
