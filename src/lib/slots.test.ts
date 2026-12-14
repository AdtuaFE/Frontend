import { describe, it, expect } from "vitest";
import {
  buildSlotPatchPayload,
  groupSlotsByCard,
  isSlotEditFormComplete,
  toSlotEditForm,
  type ScreenSlot,
} from "./slots";

function makeSlot(overrides: Partial<ScreenSlot> = {}): ScreenSlot {
  return {
    id: 1,
    screen_id: 10,
    slot_group_id: null,
    day_of_week: 1,
    label: "Morning",
    start_time: "08:00:00",
    end_time: "12:00:00",
    est_impressions_per_playback: 100,
    daily_capacity_playbacks: 960,
    total_price: 50,
    ...overrides,
  };
}

describe("groupSlotsByCard", () => {
  it("groups slots sharing slot_group_id and keeps standalone slots separate", () => {
    const cards = groupSlotsByCard([
      makeSlot({ id: 3, day_of_week: 5, slot_group_id: "g1" }),
      makeSlot({ id: 2, day_of_week: 1, slot_group_id: "g1" }),
      makeSlot({ id: 4, day_of_week: 2, start_time: "12:00:00", end_time: "16:00:00", label: "Afternoon" }),
    ]);

    expect(cards).toHaveLength(2);
    expect(cards[0].groupId).toBe("g1");
    expect(cards[0].slots.map(s => s.day_of_week)).toEqual([1, 5]);
    expect(cards[0].hasDivergence).toBe(false);
    expect(cards[0].timesVary).toBe(false);

    expect(cards[1].groupId).toBeNull();
    expect(cards[1].slots.map(s => s.id)).toEqual([4]);
  });

  it("flags price divergence without timesVary, and sets timesVary when hours differ", () => {
    const priceDiverged = groupSlotsByCard([
      makeSlot({ id: 1, day_of_week: 1, slot_group_id: "g1", total_price: 50 }),
      makeSlot({ id: 2, day_of_week: 5, slot_group_id: "g1", total_price: 90 }),
    ]);
    expect(priceDiverged[0].hasDivergence).toBe(true);
    expect(priceDiverged[0].timesVary).toBe(false);

    const timeDiverged = groupSlotsByCard([
      makeSlot({ id: 1, day_of_week: 1, slot_group_id: "g2", start_time: "08:00:00", end_time: "12:00:00" }),
      makeSlot({ id: 2, day_of_week: 5, slot_group_id: "g2", start_time: "10:00:00", end_time: "14:00:00" }),
    ]);
    expect(timeDiverged[0].hasDivergence).toBe(true);
    expect(timeDiverged[0].timesVary).toBe(true);
  });
});

describe("slot edit payload & completeness", () => {
  it("converts 24:00:00 to 00:00 for time inputs and back on save", () => {
    const initial = toSlotEditForm(makeSlot({ start_time: "18:00:00", end_time: "24:00:00" }));
    expect(initial.end_time).toBe("00:00");

    const patch = buildSlotPatchPayload({ ...initial, start_time: "19:00" }, initial);
    expect(patch).toEqual({ start_time: "19:00:00" });

    const endMidnightPatch = buildSlotPatchPayload(
      { ...initial, end_time: "00:00" },
      { ...initial, end_time: "23:00" },
    );
    expect(endMidnightPatch).toEqual({ end_time: "24:00:00" });
  });

  it("rejects cleared numeric or time fields", () => {
    const base = toSlotEditForm(makeSlot());
    expect(isSlotEditFormComplete(base)).toBe(true);
    expect(isSlotEditFormComplete({ ...base, est_impressions_per_playback: "" })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, total_price: "  " })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, start_time: "" })).toBe(false);
  });
});
