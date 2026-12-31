import { describe, it, expect } from "vitest";
import {
  buildSlotPatchPayload,
  groupSlotsByCard,
  isSlotEditFormComplete,
  toGroupEditForm,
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
    expect(cards[0].varies.times).toBe(false);

    expect(cards[1].groupId).toBeNull();
    expect(cards[1].slots.map(s => s.id)).toEqual([4]);
  });

  it("folds older slots without a group id into one card when label and hours match", () => {
    const cards = groupSlotsByCard([
      makeSlot({ id: 1, day_of_week: 2 }),
      makeSlot({ id: 2, day_of_week: 1, total_price: 80 }),
      makeSlot({ id: 3, day_of_week: 3, end_time: "13:00:00" }),
      makeSlot({ id: 4, day_of_week: 4, slot_group_id: "g1" }),
    ]);
    expect(cards.map(c => [c.groupId, c.slots.map(s => s.id)])).toEqual([[null, [2, 1]], [null, [3]], ["g1", [4]]]);
    expect(cards[0].varies.price).toBe(true);
  });

  it("flags price divergence without varies.times, and sets varies.times when hours differ", () => {
    const priceDiverged = groupSlotsByCard([
      makeSlot({ id: 1, day_of_week: 1, slot_group_id: "g1", total_price: 50 }),
      makeSlot({ id: 2, day_of_week: 5, slot_group_id: "g1", total_price: 90 }),
    ]);
    expect(priceDiverged[0].hasDivergence).toBe(true);
    expect(priceDiverged[0].varies.price).toBe(true);
    expect(priceDiverged[0].varies.times).toBe(false);

    const timeDiverged = groupSlotsByCard([
      makeSlot({ id: 1, day_of_week: 1, slot_group_id: "g2", start_time: "08:00:00", end_time: "12:00:00" }),
      makeSlot({ id: 2, day_of_week: 5, slot_group_id: "g2", start_time: "10:00:00", end_time: "14:00:00" }),
    ]);
    expect(timeDiverged[0].hasDivergence).toBe(true);
    expect(timeDiverged[0].varies.times).toBe(true);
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

  it("rejects cleared or non-positive numeric fields and cleared time fields", () => {
    const base = toSlotEditForm(makeSlot());
    expect(isSlotEditFormComplete(base)).toBe(true);
    expect(isSlotEditFormComplete({ ...base, est_impressions_per_playback: "" })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, est_impressions_per_playback: "0" })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, total_price: "0" })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, total_price: "  " })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, total_price: "65.555" })).toBe(false);
    expect(isSlotEditFormComplete({ ...base, total_price: "65.55" })).toBe(true);
    expect(isSlotEditFormComplete({ ...base, start_time: "" })).toBe(false);
  });

  it("allows resetting diverged days back to day 1's value and blocks half-edited varied times", () => {
    const [card] = groupSlotsByCard([
      makeSlot({ id: 1, day_of_week: 1, slot_group_id: "g1", start_time: "08:00:00", end_time: "12:00:00", total_price: 100 }),
      makeSlot({ id: 2, day_of_week: 5, slot_group_id: "g1", start_time: "10:00:00", end_time: "14:00:00", total_price: 200 }),
    ]);

    const initial = toGroupEditForm(card);
    expect(initial).toEqual({
      start_time: "",
      end_time: "",
      est_impressions_per_playback: "100",
      daily_capacity_playbacks: "960",
      total_price: "",
    });
    expect(isSlotEditFormComplete(initial, card.varies)).toBe(true);
    expect(buildSlotPatchPayload(initial, initial)).toEqual({});

    // Editing only Start when times vary stays incomplete so another day's range isn't inverted
    expect(isSlotEditFormComplete({ ...initial, start_time: "09:00" }, card.varies)).toBe(false);

    // Entering both Start & End unifies times, and typing Monday's price resets Friday to 100
    const unified = { ...initial, start_time: "09:00", end_time: "13:00", total_price: "100" };
    expect(isSlotEditFormComplete(unified, card.varies)).toBe(true);
    expect(buildSlotPatchPayload(unified, initial)).toEqual({
      start_time: "09:00:00",
      end_time: "13:00:00",
      total_price: 100,
    });
  });
});
