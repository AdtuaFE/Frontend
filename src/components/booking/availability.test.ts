import { describe, expect, it } from "vitest";
import { fullOnLabel, groupFill, isDateFull, monthSpan, monthsBetween, roomMap } from "./availability";
import { groupSlots, type Slot } from "./bookingFlow";

// 2026-11-16 is a Monday, 2026-11-17 a Tuesday.
const MON = "2026-11-16";
const TUE = "2026-11-17";
const slot = (id: number, day: number, label: string, start: string): Slot => ({
  id, screen_id: 1, day_of_week: day, label, start_time: `${start}:00:00`, end_time: "23:00:00",
  est_impressions_per_playback: 1, daily_capacity_playbacks: 100, total_price: 100,
});
const groups = groupSlots([slot(1, 1, "Lunch", "11"), slot(2, 2, "Lunch", "11"), slot(3, 1, "Evening", "17")]);
const [lunch, evening] = groups;
const room = (monLunch: number, tueLunch: number, monEvening: number) => roomMap([{
  slots: [
    { id: 1, capacity_spots: 100, dates: [{ date: MON, spots_left: monLunch }] },
    { id: 2, capacity_spots: 100, dates: [{ date: TUE, spots_left: tueLunch }] },
    { id: 3, capacity_spots: 100, dates: [{ date: MON, spots_left: monEvening }] },
  ],
}]);
const pick = (key: string, plays: number) => ({ key, plays });

describe("months", () => {
  it("covers each month the dates touch, with its real last day", () => {
    expect(monthsBetween("2026-12-30", "2027-02-01")).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(monthSpan("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthSpan("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthSpan("2028-02").to).toBe("2028-02-29");
  });

  it("joins a slot's dates from several months", () => {
    const m = roomMap([
      { slots: [{ id: 1, capacity_spots: 5, dates: [{ date: "2026-11-30", spots_left: 1 }] }] },
      undefined,
      { slots: [{ id: 1, capacity_spots: 5, dates: [{ date: "2026-12-07", spots_left: 2 }] }] },
    ]);
    expect([...m.get(1)!.keys()]).toEqual(["2026-11-30", "2026-12-07"]);
  });
});

describe("isDateFull", () => {
  it("with nothing picked, needs every time slot that day to be out of spots", () => {
    expect(isDateFull(room(0, 50, 1), groups, [], 15, MON)).toBe(false);
    expect(isDateFull(room(0, 50, 0), groups, [], 15, MON)).toBe(true);
  });

  it("with slots picked, is full when any of them can't fit its plays", () => {
    expect(isDateFull(room(10, 50, 100), groups, [pick(lunch.key, 10)], 15, MON)).toBe(false);
    expect(isDateFull(room(9, 50, 100), groups, [pick(lunch.key, 10)], 15, MON)).toBe(true);
    expect(isDateFull(room(100, 50, 3), groups, [pick(lunch.key, 10), pick(evening.key, 4)], 15, MON)).toBe(true);
  });

  it("counts longer ads as more spots a play", () => {
    expect(isDateFull(room(19, 50, 100), groups, [pick(lunch.key, 10)], 30, MON)).toBe(true);
    expect(isDateFull(room(20, 50, 100), groups, [pick(lunch.key, 10)], 30, MON)).toBe(false);
  });

  it("ignores a picked slot on days it doesn't run, and unknown dates", () => {
    expect(isDateFull(room(100, 0, 0), groups, [pick(evening.key, 1)], 15, TUE)).toBe(false);
    expect(isDateFull(roomMap([]), groups, [], 15, MON)).toBe(false);
    expect(isDateFull(roomMap([]), groups, [pick(lunch.key, 10)], 15, MON)).toBe(false);
  });
});

describe("groupFill", () => {
  it("averages over the dates and lists the full ones", () => {
    expect(groupFill(room(0, 54, 100), lunch, MON, TUE)).toEqual({ pct: 73, full: false, fullDates: [MON] });
  });

  it("says 100 only when nothing is left and 0 only when nothing is booked", () => {
    expect(groupFill(room(0, 0, 100), lunch, MON, TUE)).toMatchObject({ pct: 100, full: true });
    expect(groupFill(room(0, 0.5, 100), lunch, MON, TUE)).toMatchObject({ pct: 99, full: false });
    expect(groupFill(room(100, 99.9, 100), lunch, MON, TUE)).toMatchObject({ pct: 1 });
    expect(groupFill(room(100, 100, 100), lunch, MON, TUE)).toMatchObject({ pct: 0 });
  });

  it("is null when the slot doesn't run on the dates", () => {
    expect(groupFill(room(1, 1, 1), evening, TUE, TUE)).toBeNull();
  });
});

it("words full dates like the price check does", () => {
  expect(fullOnLabel([])).toBeNull();
  expect(fullOnLabel([MON])).toBe("Full on Nov 16");
  expect(fullOnLabel([MON, TUE])).toBe("Full on 2 days");
});
