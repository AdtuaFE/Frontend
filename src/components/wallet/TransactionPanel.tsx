import type { ComponentType, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CircleCheck, CircleDollarSign, CircleX, Clock, Copy, ExternalLink, Play, Send, TimerOff, Undo2, X, type LucideProps } from "lucide-react";
import { toast } from "sonner";
import type { Booking, Campaign } from "@/components/campaigns/campaignData";
import { advertiserStatus, answerDeadline } from "@/components/booking/bookingStatus";
import { fmtDay } from "@/components/booking/bookingFlow";
import { BigAmount, IconButton, InfoLabel, StatusChip } from "./WalletBits";
import { BALANCE_TIP, type TxInfo } from "./TransactionsTable";
import { KIND_ICON, cn } from "./walletStyles";
import {
  KIND_TITLE, fmtAvailable, fmtLongDate, fmtSigned, fmtStamp, fmtUsd, isCancelRefund, txAmount, txDirection, txKind, type WalletTx,
} from "./walletData";

type Event = { icon: ComponentType<LucideProps>; tone: "ok" | "now" | "pending" | "neutral"; title: string; text?: string; at?: string };

/** The one thing each backend transaction type records. Nothing before or after it is guessed. */
function ownEvent(t: WalletTx, amount: string, booking: Booking | undefined): Event {
  const fromOffer = booking?.offer_space_id != null;
  switch (txKind(t)) {
    case "deposit": return { icon: CircleCheck, tone: "ok", title: "Added to your balance", text: `${amount} is available for booking requests`, at: t.created_at };
    case "hold":
      if (!booking) return { icon: KIND_ICON.hold, tone: "neutral", title: "Held from your available balance", text: `${amount} is on hold`, at: t.created_at };
      if (fromOffer) return { icon: CircleCheck, tone: "ok", title: "You accepted the offer", text: `${amount} held from your available balance`, at: t.created_at };
      return { icon: Send, tone: "neutral", title: "Request sent", text: `${amount} held from your available balance`, at: t.created_at };
    case "returned": return { icon: Undo2, tone: "ok", title: "Returned to your balance", text: `${amount} is available again`, at: t.created_at };
    case "booked": return { icon: CircleCheck, tone: "ok", title: fromOffer ? "You accepted the offer" : "Accepted by broadcaster", text: `${amount} moved from on hold to booked`, at: t.created_at };
    default: return { icon: KIND_ICON.other, tone: "neutral", title: "Recorded", text: amount, at: t.created_at };
  }
}

function activity(t: WalletTx, i: TxInfo, mask: (s: string) => string): Event[] {
  const amount = mask(fmtUsd(txAmount(t)));
  const b = i.booking;
  const own = ownEvent(t, amount, b);
  const fromOffer = b?.offer_space_id != null;
  if (!b) return [own];
  const s = advertiserStatus(b);
  const who = i.screen?.split(",")[0] || "The broadcaster";

  if (txKind(t) === "hold") {
    const out: Event[] = [];
    if (s === "waiting" && b.created_at) {
      out.push({ icon: Clock, tone: "pending", title: "Waiting for broadcaster",
        text: `${who} has until the end of ${fmtDay(answerDeadline(b.created_at))} to answer. If they don't, ${amount} returns to your available balance.` });
    } else if (s === "not_approved") {
      out.push({ icon: Clock, tone: "pending", title: "A time slot wasn't approved", text: "Drop or move it from the booking page." });
    } else if (s === "playing") {
      out.push({ icon: Play, tone: "now", title: "Playing", text: "Paid to the broadcaster as your ad plays" });
    } else if (s === "scheduled") {
      out.push({ icon: Clock, tone: "now", title: "Scheduled", text: `Starts playing ${fmtDay(b.start_date.slice(0, 10))}` });
    } else if (s === "completed") {
      out.push({ icon: CircleCheck, tone: "ok", title: "Completed", text: "Anything that didn't play came back to your balance" });
    } else if (s === "expired") {
      out.push({ icon: TimerOff, tone: "neutral", title: "No answer within 48 hours", text: `${amount} went back to your balance` });
    } else if (s === "declined") {
      out.push({ icon: CircleX, tone: "neutral", title: "Declined by the broadcaster", text: `${amount} went back to your balance` });
    } else if (s === "withdrawn") {
      out.push({ icon: Undo2, tone: "neutral", title: "You withdrew the request", text: `${amount} went back to your balance` });
    } else if (s === "cancelled") {
      out.push({ icon: CircleX, tone: "neutral", title: "Booking cancelled" });
    }
    if (b.accepted_at && !fromOffer) out.push({ icon: CircleCheck, tone: "ok", title: "Accepted by broadcaster", text: "Moved to Booked", at: b.accepted_at });
    out.push(own);
    return out;
  }

  if (txKind(t) === "returned") {
    const out: Event[] = [own];
    if (i.breakdown && i.breakdown.kept > 0) {
      out.push({ icon: CircleDollarSign, tone: "neutral", title: i.breakdown.keptLabel === "Cancellation fee" ? "Cancellation fee kept" : "Kept for plays and fees",
        text: mask(fmtUsd(i.breakdown.kept)), at: t.created_at });
    }
    if (b.status === "cancelled" && s === "cancelled") {
      if (t.type !== "refund_to_wallet" || isCancelRefund(t, b)) out.push({ icon: CircleX, tone: "neutral", title: "Booking cancelled" });
    }
    else if (s === "expired") out.push({ icon: TimerOff, tone: "neutral", title: "No answer within 48 hours", text: "The broadcaster didn't answer the request" });
    else if (s === "declined") out.push({ icon: CircleX, tone: "neutral", title: "Declined by the broadcaster" });
    else if (s === "withdrawn") out.push({ icon: Undo2, tone: "neutral", title: "You withdrew the request" });
    else if (i.reason === "Some time slots declined") out.push({ icon: CircleX, tone: "neutral", title: `${who} declined a time slot` });
    return out;
  }

  if (txKind(t) === "booked" && b.created_at && !fromOffer) {
    return [own, { icon: Send, tone: "neutral", title: "Request sent", text: "The amount was held from your available balance", at: b.created_at }];
  }
  return [own];
}

/** Transaction details as a 400px side panel over a scrim, closed with the X or Escape. */
export function TransactionPanel({ tx, info, mask, onClose }: {
  tx: WalletTx | null;
  info: (t: WalletTx) => TxInfo;
  mask: (s: string) => string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  return (
    <DialogPrimitive.Root open={tx != null} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ds-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col bg-ds-surface-page text-ds-text-primary shadow-ds-popover outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right">
          {tx && <PanelBody tx={tx} info={info(tx)} mask={mask}
            onClose={onClose}
            onOpenCampaign={c => { onClose(); navigate(`/campaigns/${c.id}`); }}
            onOpenBooking={b => { onClose(); navigate(`/bookings/${b.id}`); }} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function PanelBody({ tx, info, mask, onClose, onOpenCampaign, onOpenBooking }: {
  tx: WalletTx;
  info: TxInfo;
  mask: (s: string) => string;
  onClose: () => void;
  onOpenCampaign: (c: Campaign) => void;
  onOpenBooking: (b: Booking) => void;
}) {
  const kind = txKind(tx), dir = txDirection(tx), amount = txAmount(tx);
  const events = activity(tx, info, mask);
  const title = info.breakdown ? "Cancellation refund" : KIND_TITLE[kind];
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(String(tx.id));
      toast.success("Transaction ID copied");
    } catch {
      toast.error("Couldn't copy the transaction ID");
    }
  };

  const rows: { term: string; value: ReactNode }[] = [
    { term: "Status", value: <StatusChip status={info.status.panel.key} /> },
    { term: "Date", value: fmtLongDate(tx.created_at) },
    ...(info.bookingId != null || info.screen ? [{
      term: "Screen",
      value: <>{info.screen || `Booking #${info.bookingId}`}
        {info.booking && <IconButton size="xs" icon={ExternalLink} label="Open booking" onClick={() => onOpenBooking(info.booking!)} />}</>,
    }] : []),
    ...(info.campaign ? [{
      term: "Campaign",
      value: <>{info.campaign.name}<IconButton size="xs" icon={ExternalLink} label={`Open ${info.campaign.name}`} onClick={() => onOpenCampaign(info.campaign!)} /></>,
    }] : info.campaignName ? [{ term: "Campaign", value: info.campaignName }] : []),
    ...(info.reason ? [{ term: "Reason", value: info.reason }] : []),
    { term: "Transaction ID", value: <>{tx.id}<IconButton size="xs" icon={Copy} label="Copy transaction ID" onClick={copyId} /></> },
  ];

  return (
    <>
      <div className="flex items-center justify-between border-b border-ds-border-default py-5 pl-6 pr-4">
        <DialogPrimitive.Title className="m-0 text-ds-heading-md">{title}</DialogPrimitive.Title>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </div>
      <div className="flex flex-1 flex-col overflow-auto">
        <div className="flex items-end justify-between gap-4 px-6 pb-2 pt-6">
          <BigAmount
            text={mask(fmtSigned(amount, dir))}
            className={cn("text-[32px] font-semibold leading-10 tracking-[-0.01em]",
              dir > 0 ? "text-ds-text-success" : dir === 0 ? "text-ds-text-tertiary" : "text-ds-text-primary")}
          />
          {info.balanceAfter != null && (
            <span className="flex flex-col items-end gap-1">
              <InfoLabel label="Balance after" tip={BALANCE_TIP} className="text-ds-body-sm text-ds-text-tertiary" />
              <b className="text-ds-heading-sm tabular-nums">{mask(fmtAvailable(info.balanceAfter))}</b>
            </span>
          )}
        </div>
        <div className="p-6 pt-4">
          <dl className="m-0 flex flex-col gap-4">
            {rows.map(r => (
              <div key={r.term} className="flex min-h-5 items-center justify-between gap-4">
                <dt className="whitespace-nowrap text-ds-body-md text-ds-text-secondary">{r.term}</dt>
                <dd className="m-0 inline-flex items-center gap-1 text-right text-ds-body-md tabular-nums text-ds-text-primary">{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {info.breakdown && (
          <div className="flex flex-col gap-3 border-t border-ds-border-subtle p-6">
            <h3 className="m-0 text-ds-heading-sm">Whole booking</h3>
            <dl className="m-0 flex flex-col gap-3 text-ds-body-md tabular-nums">
              <div className="flex justify-between gap-4"><dt className="text-ds-text-secondary">Booking total</dt><dd className="m-0">{mask(fmtUsd(info.breakdown.total))}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ds-text-secondary">{info.breakdown.keptLabel}</dt><dd className="m-0">{mask(fmtSigned(info.breakdown.kept, -1))}</dd></div>
              <div className="flex justify-between gap-4 text-ds-label-md"><dt>Returned in total</dt><dd className="m-0">{mask(fmtUsd(info.breakdown.back))}</dd></div>
            </dl>
          </div>
        )}
        <div className="flex flex-col gap-3 border-t border-ds-border-subtle p-6">
          <h3 className="m-0 text-ds-heading-sm">Activity</h3>
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {events.map((ev, n) => (
              <li key={n} className="grid grid-cols-[32px_minmax(0,1fr)] items-start gap-x-3">
                <span className={cn("grid size-8 place-items-center rounded-ds-md",
                  ev.tone === "ok" ? "bg-ds-surface-success text-ds-text-success"
                    : ev.tone === "now" ? "bg-ds-surface-brand-subtle text-ds-text-brand"
                      : ev.tone === "pending" ? "bg-ds-surface-warning text-ds-text-warning"
                        : "bg-ds-surface-muted text-ds-text-secondary")}>
                  <ev.icon className="size-4" aria-hidden="true" />
                </span>
                <span>
                  <b className="flex min-h-8 items-center text-ds-label-md">{ev.title}</b>
                  {ev.text && <p className="m-0 text-ds-body-md text-ds-text-secondary">{ev.text}</p>}
                  {ev.at && <time dateTime={ev.at} className="mt-2 block text-ds-body-sm tabular-nums text-ds-text-tertiary">{fmtStamp(ev.at)}</time>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
