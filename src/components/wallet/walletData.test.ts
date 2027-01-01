import { describe, expect, it } from "vitest";
import type { Booking, Campaign } from "@/components/campaigns/campaignData";
import {
  balancesAfter, campaignSummary, cancelBreakdown, dateFilterLabel, dateRange, exportFileName, fmtAvailable, fmtSigned, fmtUsd, fundsByCampaign, inDateRange, linkHolds,
  returnReason, splitCents, sumFunds, txDirection, txKind, txStatus, txSummary,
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

  it("sums a campaign's booked and returned money from rows that always carry a booking", () => {
    const s = campaignSummary([tx("reserve", 80), tx("release", 30), tx("debit_to_escrow", 50), tx("refund_to_wallet", 20)]);
    expect(s).toEqual({ booked: 50, returned: 20, net: 30 });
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
    expect(t).toEqual({ available: 1240, onHold: 274, booked: 300, spent: 0, total: 1814, estimated: true });
  });

  it("reads a missing wallet as all zeros", () => {
    expect(walletTotals(null, [], today)).toEqual({ available: 0, onHold: 0, booked: 0, spent: 0, total: 0, estimated: true });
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
      "Date,Description,Type,Status,Campaign,Amount,Balance,Transaction ID",
      `2026-10-27 15:33,"'=HYPERLINK(""x"")","Hold","","",-80.00,,21`,
      `2026-10-20 09:05,"Added funds","Deposit","","",1000.00,,16`,
      `2026-10-03 08:00,"Lumen Café, ""Screen 2""","Booked","","Fall menu launch",300.00,,15`,
    ]);
  });

  it("names the file after today's date", () => {
    expect(exportFileName(new Date(2026, 10, 29, 23, 30))).toBe("adtua-wallet-transactions-2026-11-29.csv");
  });
});

describe("page state", () => {
  const z = { available: 0, onHold: 0, booked: 0, spent: 0, total: 0, estimated: true };
  it("picks the state the design draws for each balance", () => {
    expect(walletView(true, z, 0)).toBe("first-visit");
    expect(walletView(false, z, 0)).toBe("first-visit");
    expect(walletView(false, z, 3)).toBe("empty");
    expect(walletView(false, { ...z, onHold: 50, total: 50 }, 3)).toBe("all-on-hold");
    expect(walletView(false, { ...z, available: 10, total: 10 }, 1)).toBe("ready");
  });
});

describe("exact money (backend #134)", () => {
  it("shows the available balance rounded down and every other amount to the nearest cent", () => {
    expect(fmtAvailable(10.9999999999)).toBe("$10.99");
    expect(fmtUsd(10.9999999999)).toBe("$11.00");
    expect(fmtUsd(1.005)).toBe("$1.01");
  });

  it("doesn't count a fraction of a cent as money to spend", () => {
    const totals = walletTotals({ available: "0.0042", reserved: "0" }, [], today);
    expect(walletView(false, totals, 2)).toBe("empty");
  });

  it("takes booked and spent from the wallet once the API sends them", () => {
    const t = walletTotals({ available: "100", reserved: "20", booked: "30.5", spent: "12.25" }, [booking(1, 1, "accepted", 999)], today);
    expect(t).toEqual({ available: 100, onHold: 20, booked: 30.5, spent: 12.25, total: 150.5, estimated: false });
  });
});

describe("rows and their bookings", () => {
  const at = (iso: string, t: WalletTx): WalletTx => ({ ...t, created_at: iso });
  const b = (over: Partial<Booking>): Booking => ({ ...booking(7, 1, "pending", 80), created_at: "2026-11-20T10:00:05Z", ...over });

  it("links a hold to the booking created right after it for the same amount", () => {
    const hold = at("2026-11-20T10:00:03Z", tx("reserve", 80, 1));
    expect([...linkHolds([hold], [b({})])]).toEqual([[1, 7]]);
  });

  it("confirms an accepted booking's hold from its moved-to-booked row", () => {
    const hold = at("2026-11-20T10:00:03Z", tx("reserve", 80, 1));
    const moved = { ...at("2026-11-21T09:00:00Z", tx("debit_to_escrow", 80, 2)), booking_id: 7 };
    expect([...linkHolds([moved, hold], [b({ status: "accepted", total_price: 60 })])]).toEqual([[1, 7]]);
  });

  it("links a hold after a time slot was dropped, counting the money released for it", () => {
    const hold = at("2026-11-20T10:00:03Z", tx("reserve", 10, 1));
    const dropped = { ...at("2026-11-20T12:00:00Z", tx("release", 4, 2)), booking_id: 7 };
    expect([...linkHolds([dropped, hold], [b({ total_price: 6 })])]).toEqual([[1, 7]]);
    const booked = { ...at("2026-11-21T09:00:00Z", tx("debit_to_escrow", 6, 3)), booking_id: 7 };
    expect([...linkHolds([booked, dropped, hold], [b({ status: "accepted", total_price: 6 })])]).toEqual([[1, 7]]);
    const expired = { ...at("2026-11-23T00:00:00Z", tx("release", 6, 3)), booking_id: 7 };
    expect([...linkHolds([expired, dropped, hold], [b({ status: "expired", total_price: 6 })])]).toEqual([[1, 7]]);
  });

  it("leaves a hold unlinked when the amount, the time or more than one booking doesn't fit", () => {
    const hold = at("2026-11-20T10:00:03Z", tx("reserve", 80, 1));
    expect(linkHolds([hold], [b({ total_price: 81 })]).size).toBe(0);
    expect(linkHolds([hold], [b({ created_at: "2026-11-20T11:00:00Z" })]).size).toBe(0);
    expect(linkHolds([hold], [b({}), b({ id: 8 })]).size).toBe(0);
  });

  it("walks the available balance back from today's, newest first", () => {
    const rows = [tx("reserve", 80, 3), tx("debit_to_escrow", 50, 2), tx("topup", 200, 1)];
    expect([...balancesAfter(rows, 120)]).toEqual([[3, 120], [2, 200], [1, 200]]);
  });

  it("shows Waiting with the answer deadline, and Expired once the hold came back", () => {
    const hold = tx("reserve", 80, 1);
    const waiting = txStatus(hold, b({}), "Cedar Gym", "2026-11-20");
    expect(waiting.table?.key).toBe("waiting");
    expect(waiting.table?.tip).toBe("Cedar Gym has until the end of Nov 22 to answer. If they don't, $80.00 comes back to your balance.");
    expect(txStatus(hold, b({ status: "expired" }), "Cedar Gym").table?.key).toBe("expired");
    expect(txStatus(hold, b({ status: "accepted" }), "Cedar Gym").table).toBeUndefined();
    expect(txStatus(tx("topup", 5), undefined, undefined).panel.key).toBe("completed");
  });

  it("names why money came back", () => {
    expect(returnReason(tx("release", 80), b({ status: "expired" }))).toBe("Request expired");
    expect(returnReason(tx("release", 80), b({ status: "rejected" }))).toBe("Declined by broadcaster");
    expect(returnReason(tx("release", 30), b({ status: "pending" }))).toBe("Some time slots declined");
    const cancelled = b({ status: "cancelled", cancelled_with_fee: true, cancel_requested_at: "2026-11-20T09:59:58Z" });
    expect(returnReason(tx("refund_to_wallet", 30), cancelled)).toBe("You cancelled the booking");
    expect(returnReason(tx("refund_to_wallet", 30), { ...cancelled, cancel_requested_at: "2026-11-21T09:00:00Z" })).toBe("Time that didn't play");
    expect(returnReason(tx("refund_to_wallet", 30), { ...cancelled, cancel_requested_at: null })).toBe("Time that didn't play");
    expect(returnReason(tx("refund_to_wallet", 30), b({ status: "active" }))).toBe("Time that didn't play");
    expect(returnReason(tx("refund_to_wallet", 30), b({ status: "completed", start_date: "2026-10-01", end_date: "2026-10-05" }))).toBe("Time that didn't play");
    expect(returnReason(tx("topup", 30), b({}))).toBeUndefined();
  });

  it("breaks a cancellation refund down into what was booked, kept and returned", () => {
    const cancelled = b({ status: "cancelled", cancelled_with_fee: true, cancel_requested_at: "2026-11-20T10:00:04Z" });
    const rows = [
      { ...tx("refund_to_wallet", 126, 3), booking_id: 7 },
      { ...tx("debit_to_escrow", 180, 2), booking_id: 7 },
    ];
    expect(cancelBreakdown(rows[0], cancelled, rows)).toEqual({ total: 180, kept: 54, back: 126, keptLabel: "Cancellation fee" });
    expect(cancelBreakdown(rows[0], b({ status: "completed" }), rows)).toBeUndefined();
    expect(cancelBreakdown(rows[0], { ...cancelled, start_date: "2026-11-01" }, rows)?.keptLabel).toBe("Kept for plays and fees");
    expect(cancelBreakdown(rows[0], { ...cancelled, cancel_requested_at: "2026-11-20T10:00:10Z" }, rows)).toBeUndefined();
    expect(cancelBreakdown(rows[0], { ...cancelled, cancel_requested_at: null }, rows)).toBeUndefined();
  });
});
