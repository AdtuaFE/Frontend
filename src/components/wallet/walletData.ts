// What /api/wallet and /api/wallet/transactions return, and the money math the wallet page shares.
// Transaction types come from the wallet_transactions check constraint in the backend schema.

import { campaignMoney, type Booking, type Campaign } from "@/components/campaigns/campaignData";
import { advertiserStatus, answerDeadline, type AdvertiserStatus, type StatusTone } from "@/components/booking/bookingStatus";
import { fmtDay } from "@/components/booking/bookingFlow";
import { exact, floorCents, roundCents } from "@/lib/money";

export type Wallet = {
  id?: number;
  advertiser_id?: number;
  /** Free to spend on new booking requests. */
  available: number | string;
  /** Held for booking requests a broadcaster hasn't answered yet. */
  reserved?: number | string;
  booked?: number | string | null;
  spent?: number | string | null;
  created_at?: string;
  updated_at?: string;
};

export type WalletTxType = "topup" | "reserve" | "release" | "debit_to_escrow" | "refund_to_wallet";

export type TxBookingRef = {
  id: number;
  campaign_id?: number | null;
  campaign_name?: string | null;
  space_name?: string | null;
  screen_names?: string[] | null;
};

/** `amount` is always positive; the type says which way the money moved. */
export type WalletTx = {
  id: number;
  wallet_id: number;
  type: WalletTxType | string;
  amount: number | string;
  booking_id: number | null;
  booking?: TxBookingRef | null;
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

export const txBookingId = (t: WalletTx): number | null => t.booking?.id ?? t.booking_id ?? null;

/* ---------- money formatting ---------- */

const usd = (n: number) =>
  Math.abs(n).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Always two decimals, the way the wallet design shows money: "$1,240.00". */
export const fmtUsd = (n: number): string => usd(roundCents(n));

export const fmtAvailable = (n: number): string => usd(floorCents(n));

/** "+$90.00", "−$80.00" (a real minus sign), or "$300.00" when nothing moved. */
export function fmtSigned(n: number, direction: 1 | -1 | 0): string {
  if (direction === 0 || roundCents(n) === 0) return fmtUsd(n);
  return `${direction > 0 ? "+" : "−"}${fmtUsd(n)}`;
}

/** "$1,240.00" as ["$1,240", ".00"], so display amounts can raise the cents. */
export function splitCents(formatted: string): [string, string] {
  const dot = formatted.lastIndexOf(".");
  return dot < 0 ? [formatted, ""] : [formatted.slice(0, dot), formatted.slice(dot)];
}

const add = (...ns: number[]) => exact(ns.reduce((s, n) => s + n, 0));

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

const HOLD_LEAD_MS = 2 * 60_000;

export function linkHolds(txs: WalletTx[], bookings: Booking[]): Map<number, number> {
  const linkedSum = new Map<number, { booked: number; released: number }>();
  for (const t of txs) {
    const id = txBookingId(t);
    if (id == null) continue;
    const s = linkedSum.get(id) ?? { booked: 0, released: 0 };
    if (t.type === "debit_to_escrow") s.booked = add(s.booked, txAmount(t));
    if (t.type === "release") s.released = add(s.released, txAmount(t));
    linkedSum.set(id, s);
  }
  const heldBy = (b: Booking): number[] => {
    const s = linkedSum.get(b.id);
    const out = new Set<number>();
    if (b.status === "pending") out.add(exact(Number(b.total_price) || 0));
    if (s?.booked) out.add(s.booked);
    if (s?.released && s.booked === 0) out.add(s.released);
    return [...out];
  };
  const taken = new Set(txs.filter(t => t.type === "reserve").map(txBookingId).filter((id): id is number => id != null));
  const links = new Map<number, number>();
  const holds = txs.filter(t => t.type === "reserve" && txBookingId(t) == null);
  for (const h of holds) {
    const at = new Date(h.created_at).getTime();
    const amount = exact(txAmount(h));
    const candidates = bookings.filter(b => {
      if (!b.created_at || taken.has(b.id)) return false;
      const lead = new Date(b.created_at).getTime() - at;
      return lead >= -5_000 && lead <= HOLD_LEAD_MS && heldBy(b).includes(amount);
    });
    if (candidates.length === 1) {
      links.set(h.id, candidates[0].id);
      taken.add(candidates[0].id);
    }
  }
  return links;
}

export function balancesAfter(txsNewestFirst: WalletTx[], available: number): Map<number, number> {
  const out = new Map<number, number>();
  let after = exact(available);
  for (const t of txsNewestFirst) {
    out.set(t.id, after);
    after = exact(after - txDirection(t) * txAmount(t));
  }
  return out;
}

export type TxStatusKey = "waiting" | "not_approved" | "expired" | "declined" | "withdrawn" | "completed";

export const TX_STATUS_LOOK: Record<TxStatusKey, { label: string; tone: StatusTone }> = {
  waiting: { label: "Waiting", tone: "warning" },
  not_approved: { label: "Not approved", tone: "warning" },
  expired: { label: "Expired", tone: "neutral" },
  declined: { label: "Declined", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  completed: { label: "Completed", tone: "success" },
};

export const TX_STATUS_ORDER: TxStatusKey[] = ["waiting", "not_approved", "expired", "declined", "withdrawn"];

export type TxStatus = { key: TxStatusKey; tip?: string };

const ENDED_UNPLAYED: Partial<Record<AdvertiserStatus, TxStatusKey>> = { expired: "expired", declined: "declined", withdrawn: "withdrawn" };

export function txStatus(t: WalletTx, booking: Booking | undefined, placeName: string | undefined, today?: string): { table?: TxStatus; panel: TxStatus } {
  const done: TxStatus = { key: "completed" };
  if (txKind(t) !== "hold" || !booking) return { panel: done };
  const s = advertiserStatus(booking, today);
  const amount = fmtUsd(txAmount(t));
  const who = placeName || "The broadcaster";
  if (s === "waiting" && booking.created_at) {
    const st: TxStatus = {
      key: "waiting",
      tip: `${who} has until the end of ${fmtDay(answerDeadline(booking.created_at))} to answer. If they don't, ${amount} comes back to your balance.`,
    };
    return { table: st, panel: st };
  }
  if (s === "not_approved") {
    const st: TxStatus = { key: "not_approved", tip: `${who} didn't approve a time slot. Drop or move it from the booking page; its money stays on hold until then.` };
    return { table: st, panel: st };
  }
  const ended = ENDED_UNPLAYED[s];
  if (ended) {
    const why = ended === "expired" ? "No answer within 48 hours." : ended === "declined" ? `${who} declined the request.` : "You withdrew the request.";
    const st: TxStatus = { key: ended, tip: `${why} ${amount} went back to your balance.` };
    return { table: st, panel: st };
  }
  return { panel: done };
}

export function returnReason(t: WalletTx, booking: Booking | undefined, today?: string): string | undefined {
  if (txKind(t) !== "returned" || !booking) return undefined;
  const s = advertiserStatus(booking, today);
  if (t.type === "release") {
    if (s === "expired") return "Request expired";
    if (s === "declined") return "Declined by broadcaster";
    if (s === "withdrawn") return "Request withdrawn";
    return "Some time slots declined";
  }
  if (booking.status === "cancelled") return booking.cancelled_with_fee ? "You cancelled the booking" : "Booking cancelled";
  if (s === "completed") return "Time that didn't play";
  return "Time slot released";
}

export function stillBooked(t: WalletTx, booking: Booking | undefined): number | undefined {
  if (txKind(t) !== "returned" || !booking) return undefined;
  if (!["pending", "accepted", "active"].includes(booking.status)) return undefined;
  const left = Number(booking.total_price) || 0;
  return left > 0 ? left : undefined;
}

export type CancelBreakdown = { total: number; kept: number; back: number; keptLabel: string };

export function cancelBreakdown(t: WalletTx, booking: Booking | undefined, txs: WalletTx[]): CancelBreakdown | undefined {
  if (t.type !== "refund_to_wallet" || booking?.status !== "cancelled") return undefined;
  const mine = txs.filter(x => txBookingId(x) === booking.id);
  const total = add(...mine.filter(x => x.type === "debit_to_escrow").map(txAmount));
  const back = add(...mine.filter(x => x.type === "refund_to_wallet").map(txAmount));
  if (total <= 0) return undefined;
  const kept = exact(Math.max(0, total - back));
  const slots = booking.booking_slots ?? [];
  const counted = slots.some(s => s.play_count != null);
  const played = counted ? slots.some(s => (s.play_count ?? 0) > 0) : t.created_at.slice(0, 10) >= booking.start_date.slice(0, 10);
  return { total, kept, back, keptLabel: played ? "Played and fees kept" : "Cancellation fee" };
}

/* ---------- CSV export ---------- */

export const EXPORT_COLUMNS = ["Date", "Description", "Type", "Status", "Campaign", "Amount", "Balance", "Transaction ID"];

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
  status: (t: WalletTx) => string | undefined = () => undefined,
  balance: (t: WalletTx) => number | undefined = () => undefined,
): string {
  const lines = txs.map(t => {
    const dir = txDirection(t);
    const amount = roundCents(dir < 0 ? -txAmount(t) : txAmount(t)).toFixed(2);
    const bal = balance(t);
    return [
      csvDate(t.created_at),
      csvText(describe(t).title),
      csvText(KIND_LABEL[txKind(t)]),
      csvText(status(t) ?? ""),
      csvText(campaignName(t) ?? ""),
      amount,
      bal == null ? "" : floorCents(bal).toFixed(2),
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

export type WalletTotals = {
  available: number;
  onHold: number;
  booked: number;
  spent: number;
  total: number;
  estimated: boolean;
};

const num = (v: number | string | null | undefined) => (v == null || v === "" ? null : Number(v));

/**
 * Available and on hold come straight from the wallet. Booked is what's been accepted but not
 * yet played, worked out the same way the campaign pages do it.
 */
export function walletTotals(wallet: Wallet | null, bookings: Booking[], today = new Date()): WalletTotals {
  const available = exact(Number(wallet?.available ?? 0) || 0);
  const onHold = exact(Number(wallet?.reserved ?? 0) || 0);
  const apiBooked = num(wallet?.booked), apiSpent = num(wallet?.spent);
  const fromApi = apiBooked != null && apiSpent != null && Number.isFinite(apiBooked) && Number.isFinite(apiSpent);
  const m = fromApi ? null : campaignMoney(0, bookings, today);
  const booked = fromApi ? exact(apiBooked!) : m!.booked;
  const spent = fromApi ? exact(apiSpent!) : m!.spent;
  return {
    available, onHold, booked, spent,
    total: roundCents(floorCents(available) + roundCents(onHold) + roundCents(booked)),
    estimated: !fromApi,
  };
}

export type CampaignFunds = { campaign: Campaign; spent: number; booked: number; onHold: number; total: number };

/** One row per campaign that has money in it, newest campaign first. */
export function fundsByCampaign(campaigns: Campaign[], bookings: Booking[], today = new Date()): CampaignFunds[] {
  return campaigns
    .map(campaign => {
      const m = campaignMoney(Number(campaign.total_budget) || 0, bookings.filter(b => b.campaign_id === campaign.id), today);
      return { campaign, spent: m.spent, booked: m.booked, onHold: m.waiting, total: roundCents(m.spent + m.booked + m.waiting) };
    })
    .filter(r => r.total > 0)
    .sort((a, b) => b.campaign.created_at.localeCompare(a.campaign.created_at));
}

export function sumFunds(rows: CampaignFunds[]) {
  const sum = (k: "spent" | "booked" | "onHold" | "total") => roundCents(rows.reduce((s, r) => s + r[k], 0));
  return { spent: sum("spent"), booked: sum("booked"), onHold: sum("onHold"), total: sum("total") };
}

/** Money in and out of the available balance across these transactions. */
export function txSummary(txs: WalletTx[]) {
  let moneyIn = 0, moneyOut = 0, returned = 0;
  for (const t of txs) {
    const d = txDirection(t);
    if (d > 0) moneyIn = add(moneyIn, txAmount(t));
    else if (d < 0) moneyOut = add(moneyOut, txAmount(t));
    if (txKind(t) === "returned") returned = add(returned, txAmount(t));
  }
  return {
    moneyIn: roundCents(moneyIn), moneyOut: roundCents(moneyOut), net: roundCents(moneyIn - moneyOut),
    returned: roundCents(returned), netSpend: roundCents(moneyOut - returned),
  };
}

/** Which state of the wallet page to show. */
export type WalletView = "first-visit" | "empty" | "all-on-hold" | "ready";

export function walletView(walletMissing: boolean, totals: WalletTotals, txCount: number): WalletView {
  if (walletMissing) return "first-visit";
  if (floorCents(totals.available) > 0) return "ready";
  if (totals.onHold + totals.booked > 0) return "all-on-hold";
  return txCount === 0 ? "first-visit" : "empty";
}
