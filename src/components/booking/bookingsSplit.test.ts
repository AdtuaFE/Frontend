import { describe, expect, it } from "vitest";
import { openParam, splitBookings } from "./bookingsSplit";

const ME = 7;
const b = (id: number, broadcaster_id: number, campaign_id: number) => ({ id, broadcaster_id, campaign_id });

// 1: someone else's request on my screen · 2: my booking on someone else's screen
// 3: my own campaign on my own screen (a self-booking)
const all = [b(1, ME, 100), b(2, 9, 200), b(3, ME, 200)];
const ids = (list: { id: number }[] | null) => list?.map(x => x.id) ?? null;

describe("Bookings page split", () => {
  it("screen owners only get the owner view", () => {
    const s = splitBookings(all.filter(x => x.broadcaster_id === ME), ME, { isAdvertiser: false, isBroadcaster: true });
    expect(ids(s.owner)).toEqual([1, 3]);
    expect(s.mine).toBeNull();
    expect([...s.selfIds]).toEqual([]);
  });

  it("advertisers only get their own bookings", () => {
    const s = splitBookings([b(2, 9, 200)], ME, { isAdvertiser: true, isBroadcaster: false }, [200]);
    expect(s.owner).toBeNull();
    expect(ids(s.mine)).toEqual([2]);
  });

  it("dual-role users get the owner view for their screens and their own bookings elsewhere", () => {
    const s = splitBookings(all, ME, { isAdvertiser: true, isBroadcaster: true }, [200]);
    expect(ids(s.owner)).toEqual([1, 3]);
    expect(ids(s.mine)).toEqual([2]);
  });

  it("a self-booking reaches the owner view, tagged as your own", () => {
    const s = splitBookings(all, ME, { isAdvertiser: true, isBroadcaster: true }, [200]);
    expect(s.owner?.some(x => x.id === 3)).toBe(true);
    expect(s.mine?.some(x => x.id === 3)).toBe(false);
    expect([...s.selfIds]).toEqual([3]);
  });

  it("puts nothing in the owner view before the user is known", () => {
    expect(splitBookings(all, undefined, { isAdvertiser: true, isBroadcaster: true }).owner).toEqual([]);
  });

  it("reads a ?open link", () => {
    expect(openParam("812")).toBe(812);
    expect(openParam("81x")).toBeNull();
    expect(openParam("")).toBeNull();
    expect(openParam(null)).toBeNull();
  });
});
