import { describe, expect, it } from "vitest";
import { fmtPrice } from "@/components/browse/browseData";
import { fmtCampaignMoney, fmtMoney } from "@/components/campaigns/campaignData";
import { ceilCents, exact, floorCents, isWholeCents, roundCents } from "./money";

describe("rounding to cents", () => {
  it("rounds to the nearest cent", () => {
    expect(roundCents(10.8333333333)).toBe(10.83);
    // Exact half cents go up, like Postgres round(), whatever the float underneath looks like.
    for (const [raw, shown] of [[1.005, 1.01], [0.855, 0.86], [2.675, 2.68], [10.125, 10.13], [-1.005, -1.01], [600000.555, 600000.56]]) {
      expect(roundCents(raw)).toBe(shown);
    }
    for (let c = 0; c <= 200_000; c++) expect(roundCents(Number(`${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}5`))).toBe((c + 1) / 100);
    expect(roundCents(1.0049999999)).toBe(1);
    expect(Object.is(roundCents(-0.001), 0)).toBe(true);
  });

  it("rounds a balance down, but never takes a cent off a whole amount", () => {
    expect(floorCents(96.5278)).toBe(96.52);
    expect(floorCents(10.9999999999)).toBe(10.99);
    expect(floorCents(0.0027)).toBe(0);
    for (let c = 0; c <= 200_000; c++) expect(floorCents(c / 100)).toBe(c / 100);
    expect(floorCents(600000.55)).toBe(600000.55);
  });

  it("rounds a top-up up, but never adds a cent to a whole amount", () => {
    expect(ceilCents(0.0000000001)).toBe(0.01);
    expect(ceilCents(10.3 - 10)).toBe(0.3);
    expect(ceilCents(1.1 - 1)).toBe(0.1);
    expect(ceilCents(5.001)).toBe(5.01);
  });

  it("shows the same cents whichever formatter a screen uses", () => {
    for (const n of [0.855, 1.005, 2.675, 10.8333333333]) {
      const shown = `$${roundCents(n).toFixed(2)}`;
      expect([fmtPrice(n), fmtMoney(n), fmtCampaignMoney(n)]).toEqual([shown, shown, shown]);
    }
  });

  it("keeps the backend's 10 decimals and drops float noise", () => {
    expect(exact(1.7083333333)).toBe(1.7083333333);
    expect(exact(0.1 + 0.2)).toBe(0.3);
  });
});

describe("isWholeCents", () => {
  it("allows at most 2 decimals", () => {
    for (const ok of ["65", "65.5", "65.55", "65.550", "0.01", "1.15", ".5", " 65 "]) expect(isWholeCents(ok)).toBe(true);
    for (const bad of ["65.555", "0.001", "10.0000000001", "abc", "", "0x10", "1e2", "1_0", "-5"]) expect(isWholeCents(bad)).toBe(false);
  });
});
