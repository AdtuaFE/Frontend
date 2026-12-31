import { describe, expect, it } from "vitest";
import { groupByTime, timeGroupName, timeGroupSchedule } from "./timeGroups";

const slot = (id: number, day: number, over = {}) =>
  ({ id, screen_id: 1, label: "Lunch", day_of_week: day, start_time: "11:00:00", end_time: "14:00:00", ...over });
const slots = [
  slot(1, 3), slot(2, 1), slot(3, 2),
  slot(4, 1, { label: "Breakfast", start_time: "07:00:00", end_time: "09:00:00" }),
  slot(5, 4, { screen_id: 2 }),
];
const slotOf = (id: number) => slots.find(s => s.id === id);
const rows = (...ids: number[]) => ids.map(slot_id => ({ slot_id, plays: slot_id === 3 ? 20 : 10 }));

describe("groupByTime", () => {
  it("shows a time slot once with its days, earliest first", () => {
    const groups = groupByTime(rows(1, 2, 3, 4), slotOf);
    expect(groups.map(g => [g.label, g.days, g.items.map(r => r.slot_id)])).toEqual([
      ["Breakfast", [1], [4]],
      ["Lunch", [1, 2, 3], [2, 3, 1]],
    ]);
    expect(timeGroupSchedule(groups[1])).toBe("Mon to Wed, 11 AM to 2 PM UTC");
    expect(timeGroupName(groups[1])).toBe("Lunch (Mon to Wed, 11 AM to 2 PM UTC)");
  });

  it("keeps screens apart, and rows that differ in what `split` looks at", () => {
    expect(groupByTime(rows(1, 5), slotOf)).toHaveLength(2);
    expect(groupByTime(rows(1, 2, 3), slotOf, r => r.plays).map(g => g.days)).toEqual([[1, 3], [2]]);
  });

  it("lists slots it knows nothing about one by one", () => {
    const groups = groupByTime(rows(8, 9), slotOf);
    expect(groups.map(timeGroupName)).toEqual(["Slot 8", "Slot 9"]);
    expect(groups.map(timeGroupSchedule)).toEqual(["", ""]);
  });
});
