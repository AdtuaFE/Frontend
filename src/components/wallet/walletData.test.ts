import { describe, expect, it } from "vitest";
import type { Booking, Campaign } from "@/components/campaigns/campaignData";
import {
  dateFilterLabel, dateRange, exportFileName, fmtSigned, fmtUsd, fundsByCampaign, inDateRange, splitCents, sumFunds, txDirection, txKind, txSummary,
  transactionsCsv, walletTotals, walletView,
  type WalletTx,
} from "./walletData";

const tx = (type: string, amount: number | string, id = 1): WalletTx =>
  ({ id, wallet_id: 1, type, amount, booking_id: null, created_at: "2026-11-20T10:00:00Z" });

const campaign = (id: number, budget = 1000, created = "2026-10-01"): Campaign => ({
  id, advertiser_id: 1, name: `C${id}`, objective: null, start_date: "2026-11-01", end_date: "2026-11-30",
  total_budget: budget, location: null, visibility: null, ad_type: null, status: "active", created_at: created,
});

const booking = (id: number, campaign_id: number, status: Booking["status"], price: number, start = "2026-12-01", end = "2026-12-10"): Booking =>
  ({ id, campaign_id, space_id: 1, status, start_date: start, end_date: end, total_price: price });

const today = new Date(2026, 10, 20);

describe("transaction types", () => {
  it("maps every backend type to a kind and direction", () => {
    expect(["topup", "reserve", "release", "debit_to_escrow", "refund_to_wallet"].map(t => [txKind(tx(t, 1)), txDirection(tx(t, 1))]))
      .toEqual([["deposit", 1], ["hold", -1], ["returned", 1], ["booked", 0], ["returned", 1]]);
  });

  it("treats an unknown type as other, moving nothing", () => {
    expect(txKind(tx("chargeback", 5))).toBe("other");
    expect(txDirection(tx("chargeback", 5))).toBe(0);
  });

  it("sums money in and out of the available balance, skipping moves to booked", () => {
    const s = txSummary([tx("topup", "1000.00"), tx("reserve", 80), tx("release", 30), tx("debit_to_escrow", 50), tx("refund_to_wallet", 20)]);
    expect(s).toEqual({ moneyIn: 1050, moneyOut: 80, net: 970 });
  });
});

describe("formatting", () => {
  it("always shows two decimals and a real minus sign", () => {
    expect(fmtUsd(1240)).toBe("$1,240.00");
    expect(fmtSigned(80, -1)).toBe("−$80.00");
    expect(fmtSigned(90, 1)).toBe("+$90.00");
    expect(fmtSigned(300, 0)).toBe("$300.00");
    expect(splitCents("$1,240.00")).toEqual(["$1,240", ".00"]);
  });
});

describe("balance totals", () => {
  it("takes available and on hold from the wallet and booked from accepted bookings", () => {
    const t = walletTotals({ id: 1, advertiser_id: 1, available: "1240", reserved: "274", created_at: "" },
      [booking(1, 1, "accepted", 300), booking(2, 1, "pending", 274)], today);
    expect(t).toEqual({ available: 1240, onHold: 274, booked: 300, total: 1814 });
  });

  it("reads a missing wallet as all zeros", () => {
    expect(walletTotals(null, [], today)).toEqual({ available: 0, onHold: 0, booked: 0, total: 0 });
  });
});

describe("funds by campaign", () => {
  it("lists only campaigns with money in them, newest first, with a total", () => {
    const rows = fundsByCampaign(
      [campaign(1, 1500, "2026-09-01"), campaign(2, 500, "2026-10-01"), campaign(3, 200, "2026-11-01")],
      [booking(1, 1, "completed", 183, "2026-10-01", "2026-10-05"), booking(2, 1, "accepted", 300), booking(3, 1, "pending", 274), booking(4, 2, "completed", 410, "2026-10-01", "2026-10-02")],
      today,
    );
    expect(rows.map(r => [r.campaign.id, r.spent, r.booked, r.onHold, r.total])).toEqual([[2, 410, 0, 0, 410], [1, 183, 300, 274, 757]]);
    expect(sumFunds(rows)).toEqual({ spent: 593, booked: 300, onHold: 274, total: 1167 });
  });
});

describe("date filter", () => {
  const now = new Date(2026, 10, 29, 15, 0); // Nov 29, 2026, 3 PM local
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).toISOString();

  it("counts today as the first of the last N days", () => {
    const r = dateRange({ preset: "7d" }, now);
    expect(inDateRange(at(2026, 10, 23, 0), r)).toBe(true);
    expect(inDateRange(at(2026, 10, 22, 23), r)).toBe(false);
    expect(inDateRange(at(2026, 10, 29, 14), r)).toBe(true);
  });

  it("starts this year on Jan 1 and treats all time as open", () => {
    expect(inDateRange(at(2026, 0, 1, 0), dateRange({ preset: "year" }, now))).toBe(true);
    expect(inDateRange(at(2025, 11, 31, 23), dateRange({ preset: "year" }, now))).toBe(false);
    expect(inDateRange(at(2001, 0, 1), dateRange({ preset: "all" }, now))).toBe(true);
  });

  it("includes both whole end days of a custom range, and one day when only a start is picked", () => {
    const r = dateRange({ preset: "custom", from: new Date(2026, 9, 1), to: new Date(2026, 9, 20) }, now);
    expect(inDateRange(at(2026, 9, 1, 0), r)).toBe(true);
    expect(inDateRange(at(2026, 9, 20, 23), r)).toBe(true);
    expect(inDateRange(at(2026, 9, 21, 0), r)).toBe(false);
    const one = dateRange({ preset: "custom", from: new Date(2026, 9, 5) }, now);
    expect(inDateRange(at(2026, 9, 5, 22), one)).toBe(true);
    expect(inDateRange(at(2026, 9, 6, 1), one)).toBe(false);
  });

  it("labels the chip", () => {
    expect(dateFilterLabel({ preset: "all" }, now)).toBe("All time");
    expect(dateFilterLabel({ preset: "30d" }, now)).toBe("Last 30 days");
    expect(dateFilterLabel({ preset: "custom", from: new Date(2026, 10, 1), to: new Date(2026, 10, 20) }, now)).toBe("Nov 1 to Nov 20");
    expect(dateFilterLabel({ preset: "custom", from: new Date(2026, 10, 1) }, now)).toBe("Nov 1");
  });
});

describe("CSV export", () => {
  it("writes a header, signed amounts and quoted text, guarding against formulas", () => {
    const rows = [
      { ...tx("reserve", 80, 21), created_at: new Date(2026, 9, 27, 15, 33).toISOString() },
      { ...tx("topup", "1000", 16), created_at: new Date(2026, 9, 20, 9, 5).toISOString() },
      { ...tx("debit_to_escrow", 300, 15), created_at: new Date(2026, 9, 3, 8, 0).toISOString() },
    ];
    const titles: Record<number, string> = { 21: '=HYPERLINK("x")', 16: "Added funds", 15: 'Lumen Café, "Screen 2"' };
    const csv = transactionsCsv(rows, t => ({ title: titles[t.id] }), t => (t.id === 15 ? "Fall menu launch" : undefined));
    expect(csv.split("\r\n")).toEqual([
      "Date,Description,Type,Campaign,Amount,Transaction ID",
      `2026-10-27 15:33,"'=HYPERLINK(""x"")","Hold","",-80.00,21`,
      `2026-10-20 09:05,"Added funds","Deposit","",1000.00,16`,
      `2026-10-03 08:00,"Lumen Café, ""Screen 2""","Booked","Fall menu launch",300.00,15`,
    ]);
  });

  it("names the file after today's date", () => {
    expect(exportFileName(new Date(2026, 10, 29, 23, 30))).toBe("adtua-wallet-transactions-2026-11-29.csv");
  });
});

describe("page state", () => {
  const z = { available: 0, onHold: 0, booked: 0, total: 0 };
  it("picks the state the design draws for each balance", () => {
    expect(walletView(true, z, 0)).toBe("first-visit");
    expect(walletView(false, z, 0)).toBe("first-visit");
    expect(walletView(false, z, 3)).toBe("empty");
    expect(walletView(false, { ...z, onHold: 50, total: 50 }, 3)).toBe("all-on-hold");
    expect(walletView(false, { ...z, available: 10, total: 10 }, 1)).toBe("ready");
  });
});
