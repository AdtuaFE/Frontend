// What /api/wallet and /api/wallet/transactions return, and the money math the wallet page shares.
// Transaction types come from the wallet_transactions check constraint in the backend schema.

import { campaignMoney, type Booking, type Campaign } from "@/components/campaigns/campaignData";

export type Wallet = {
  id: number;
  advertiser_id: number;
  /** Free to spend on new booking requests. */
  available: number | string;
  /** Held for booking requests a broadcaster hasn't answered yet. */
  reserved?: number | string;
  created_at: string;
  updated_at?: string;
};

export type WalletTxType = "topup" | "reserve" | "release" | "debit_to_escrow" | "refund_to_wallet";

/** `amount` is always positive; the type says which way the money moved. */
export type WalletTx = {
  id: number;
  wallet_id: number;
  type: WalletTxType | string;
  amount: number | string;
  booking_id: number | null;
  created_at: string;
};

/** How the wallet page groups the backend's transaction types. */
export type TxKind = "deposit" | "hold" | "returned" | "booked" | "other";

const KIND_BY_TYPE: Record<WalletTxType, TxKind> = {
  topup: "deposit",
  reserve: "hold",
  release: "returned",
  refund_to_wallet: "returned",
  debit_to_escrow: "booked",
};

export const txKind = (t: WalletTx): TxKind => KIND_BY_TYPE[t.type as WalletTxType] ?? "other";

export const KIND_LABEL: Record<TxKind, string> = {
  deposit: "Deposit",
  hold: "Hold",
  returned: "Returned",
  booked: "Booked",
  other: "Other",
};

export const KIND_FILTER_LABEL: Record<TxKind, string> = {
  deposit: "Deposits",
  hold: "Holds",
  returned: "Returned",
  booked: "Booked",
  other: "Other",
};

/** Panel titles, matching the design's side panels. */
export const KIND_TITLE: Record<TxKind, string> = {
  deposit: "Deposit",
  hold: "Hold",
  returned: "Returned funds",
  booked: "Moved to booked",
  other: "Transaction",
};

export const KIND_ORDER: TxKind[] = ["deposit", "hold", "returned", "booked", "other"];

/**
 * Which way the available balance moved: +1 in, -1 out, 0 when it didn't move at all
 * (debit_to_escrow takes money from on hold, not from available).
 */
export function txDirection(t: WalletTx): 1 | -1 | 0 {
  const k = txKind(t);
  if (k === "deposit" || k === "returned") return 1;
  if (k === "hold") return -1;
  return 0;
}

export const txAmount = (t: WalletTx) => Number(t.amount) || 0;

/* ---------- money formatting ---------- */

/** Always two decimals, the way the wallet design shows money: "$1,240.00". */
export function fmtUsd(n: number): string {
  return Math.abs(n).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "+$90.00", "−$80.00" (a real minus sign), or "$300.00" when nothing moved. */
export function fmtSigned(n: number, direction: 1 | -1 | 0): string {
  if (direction === 0 || n === 0) return fmtUsd(n);
  return `${direction > 0 ? "+" : "−"}${fmtUsd(n)}`;
}

/** "$1,240.00" as ["$1,240", ".00"], so display amounts can raise the cents. */
export function splitCents(formatted: string): [string, string] {
  const dot = formatted.lastIndexOf(".");
  return dot < 0 ? [formatted, ""] : [formatted.slice(0, dot), formatted.slice(dot)];
}

const round = (n: number) => Math.round(n * 100) / 100;

/* ---------- dates ---------- */

/** "Oct 27" this year, "Oct 27, 2025" otherwise. */
export function fmtShortDate(iso: string, today = new Date()): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "October 20, 2026" */
export const fmtLongDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** "Oct 20, 3:22 PM" */
export const fmtStamp = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/* ---------- date filter ---------- */

export type DatePreset = "all" | "7d" | "30d" | "90d" | "year" | "custom";
export type DateFilter = { preset: DatePreset; from?: Date; to?: Date };

export const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
  { key: "year", label: "This year" },
  { key: "custom", label: "Custom range" },
];

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayEnd = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

/** The local-time window a date filter covers, both ends included. Null means open-ended. */
export function dateRange(f: DateFilter, today = new Date()): { from: Date | null; to: Date | null } {
  const back = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
  switch (f.preset) {
    case "7d": return { from: back(7), to: null };
    case "30d": return { from: back(30), to: null };
    case "90d": return { from: back(90), to: null };
    case "year": return { from: new Date(today.getFullYear(), 0, 1), to: null };
    case "custom":
      return f.from ? { from: dayStart(f.from), to: dayEnd(f.to ?? f.from) } : { from: null, to: null };
    default: return { from: null, to: null };
  }
}

export function inDateRange(iso: string, range: { from: Date | null; to: Date | null }): boolean {
  const t = new Date(iso).getTime();
  return (!range.from || t >= range.from.getTime()) && (!range.to || t <= range.to.getTime());
}

/** "All time", "Last 30 days", or "Nov 1 to Nov 20" for a custom range. */
export function dateFilterLabel(f: DateFilter, today = new Date()): string {
  if (f.preset !== "custom") return DATE_PRESETS.find(p => p.key === f.preset)?.label ?? "All time";
  if (!f.from) return "Custom range";
  const day = (d: Date) => fmtShortDate(d.toISOString(), today);
  return !f.to || dayStart(f.to).getTime() === dayStart(f.from).getTime() ? day(f.from) : `${day(f.from)} to ${day(f.to)}`;
}

/* ---------- CSV export ---------- */

export const EXPORT_COLUMNS = ["Date", "Description", "Type", "Campaign", "Amount", "Transaction ID"];

/** "2026-10-27 15:33" in local time, which spreadsheets read as a date. */
function csvDate(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Quote a text cell, and stop a spreadsheet from running it as a formula (=, +, -, @ at the start). */
function csvText(s: string): string {
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * The CSV for these transactions, newest first as shown. Amounts are plain signed numbers
 * (money out negative) so they add up in a spreadsheet; "Booked" moves are unsigned like the table.
 */
export function transactionsCsv(
  txs: WalletTx[],
  describe: (t: WalletTx) => { title: string },
  campaignName: (t: WalletTx) => string | undefined,
): string {
  const lines = txs.map(t => {
    const dir = txDirection(t);
    const amount = (dir < 0 ? -txAmount(t) : txAmount(t)).toFixed(2);
    return [
      csvDate(t.created_at),
      csvText(describe(t).title),
      csvText(KIND_LABEL[txKind(t)]),
      csvText(campaignName(t) ?? ""),
      amount,
      String(t.id),
    ].join(",");
  });
  return [EXPORT_COLUMNS.join(","), ...lines].join("\r\n");
}

/** "adtua-wallet-transactions-2026-11-29.csv" */
export function exportFileName(today = new Date()): string {
  return `adtua-wallet-transactions-${csvDate(today.toISOString()).slice(0, 10)}.csv`;
}

/* ---------- balance and campaign totals ---------- */

export type WalletTotals = { available: number; onHold: number; booked: number; total: number };

/**
 * Available and on hold come straight from the wallet. Booked is what's been accepted but not
 * yet played, worked out the same way the campaign pages do it.
 */
export function walletTotals(wallet: Wallet | null, bookings: Booking[], today = new Date()): WalletTotals {
  const available = round(Number(wallet?.available ?? 0) || 0);
  const onHold = round(Number(wallet?.reserved ?? 0) || 0);
  const booked = round(campaignMoney(0, bookings, today).booked);
  return { available, onHold, booked, total: round(available + onHold + booked) };
}

export type CampaignFunds = { campaign: Campaign; spent: number; booked: number; onHold: number; total: number };

/** One row per campaign that has money in it, newest campaign first. */
export function fundsByCampaign(campaigns: Campaign[], bookings: Booking[], today = new Date()): CampaignFunds[] {
  return campaigns
    .map(campaign => {
      const m = campaignMoney(Number(campaign.total_budget) || 0, bookings.filter(b => b.campaign_id === campaign.id), today);
      return { campaign, spent: m.spent, booked: m.booked, onHold: m.waiting, total: round(m.spent + m.booked + m.waiting) };
    })
    .filter(r => r.total > 0)
    .sort((a, b) => b.campaign.created_at.localeCompare(a.campaign.created_at));
}

export function sumFunds(rows: CampaignFunds[]) {
  const add = (k: "spent" | "booked" | "onHold" | "total") => round(rows.reduce((s, r) => s + r[k], 0));
  return { spent: add("spent"), booked: add("booked"), onHold: add("onHold"), total: add("total") };
}

/** Money in and out of the available balance across these transactions. */
export function txSummary(txs: WalletTx[]) {
  let moneyIn = 0, moneyOut = 0;
  for (const t of txs) {
    const d = txDirection(t);
    if (d > 0) moneyIn += txAmount(t);
    else if (d < 0) moneyOut += txAmount(t);
  }
  return { moneyIn: round(moneyIn), moneyOut: round(moneyOut), net: round(moneyIn - moneyOut) };
}

/** Which state of the wallet page to show. */
export type WalletView = "first-visit" | "empty" | "all-on-hold" | "ready";

export function walletView(walletMissing: boolean, totals: WalletTotals, txCount: number): WalletView {
  if (walletMissing) return "first-visit";
  if (totals.available > 0) return "ready";
  if (totals.onHold + totals.booked > 0) return "all-on-hold";
  return txCount === 0 ? "first-visit" : "empty";
}
