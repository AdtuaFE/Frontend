import { describe, expect, it } from "vitest";
import { pausedSlots } from "./heldNote";

describe("why an owner sees Ads paused", () => {
  it("splits paused slots by campaign pause and the advertiser's own pause", () => {
    expect(pausedSlots([
      { slot_id: 1, status: "held", auto_held: true },
      { slot_id: 2, status: "held", auto_held: false },
      { slot_id: 3, status: "approved", auto_held: false },
      { slot_id: 4, status: "released", auto_held: false },
    ])).toEqual({ byCampaign: [1], byAdvertiser: [2] });
  });

  it("treats a missing flag as the advertiser's own pause, and nothing paused as nothing", () => {
    expect(pausedSlots([{ slot_id: 5, status: "held" }])).toEqual({ byCampaign: [], byAdvertiser: [5] });
    expect(pausedSlots([{ slot_id: 6, status: "approved" }])).toEqual({ byCampaign: [], byAdvertiser: [] });
  });
});
