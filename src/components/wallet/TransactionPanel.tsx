import type { ComponentType, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CircleCheck, Copy, ExternalLink, Send, Undo2, X, type LucideProps } from "lucide-react";
import { toast } from "sonner";
import type { Campaign } from "@/components/campaigns/campaignData";
import { BigAmount, IconButton } from "./WalletBits";
import type { TxDescription } from "./TransactionsTable";
import { KIND_ICON, cn } from "./walletStyles";
import {
  KIND_TITLE, fmtLongDate, fmtSigned, fmtStamp, fmtUsd, txAmount, txDirection, txKind, type TxKind, type WalletTx,
} from "./walletData";

type Event = { icon: ComponentType<LucideProps>; tone: "ok" | "neutral"; title: string; text: string };

/** The one thing each backend transaction type records. Nothing before or after it is guessed. */
function activity(kind: TxKind, amount: string): Event {
  switch (kind) {
    case "deposit": return { icon: CircleCheck, tone: "ok", title: "Added to your balance", text: `${amount} is available for booking requests` };
    case "hold": return { icon: Send, tone: "neutral", title: "Request sent", text: `${amount} held from your available balance` };
    case "returned": return { icon: Undo2, tone: "ok", title: "Returned to your balance", text: `${amount} is available again` };
    case "booked": return { icon: CircleCheck, tone: "ok", title: "Accepted by broadcaster", text: `${amount} moved from on hold to booked` };
    default: return { icon: KIND_ICON.other, tone: "neutral", title: "Recorded", text: amount };
  }
}

/** Transaction details as a 400px side panel over a scrim, closed with the X or Escape. */
export function TransactionPanel({ tx, describe, campaignOf, screenOf, mask, onClose }: {
  tx: WalletTx | null;
  describe: (t: WalletTx) => TxDescription;
  campaignOf: (t: WalletTx) => Campaign | undefined;
  screenOf: (t: WalletTx) => string | undefined;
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
          {tx && <PanelBody tx={tx} describe={describe} campaign={campaignOf(tx)} screen={screenOf(tx)} mask={mask}
            onClose={onClose} onOpenCampaign={c => { onClose(); navigate(`/campaigns/${c.id}`); }} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function PanelBody({ tx, describe, campaign, screen, mask, onClose, onOpenCampaign }: {
  tx: WalletTx;
  describe: (t: WalletTx) => TxDescription;
  campaign: Campaign | undefined;
  screen: string | undefined;
  mask: (s: string) => string;
  onClose: () => void;
  onOpenCampaign: (c: Campaign) => void;
}) {
  const kind = txKind(tx), dir = txDirection(tx), amount = txAmount(tx);
  const ev = activity(kind, mask(fmtUsd(amount)));
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(String(tx.id));
      toast.success("Transaction ID copied");
    } catch {
      toast.error("Couldn't copy the transaction ID");
    }
  };

  const rows: { term: string; value: ReactNode }[] = [
    { term: "Date", value: fmtLongDate(tx.created_at) },
    ...(tx.booking_id != null ? [{ term: "Screen", value: screen || describe(tx).title }] : []),
    ...(campaign ? [{
      term: "Campaign",
      value: <>{campaign.name}<IconButton size="xs" icon={ExternalLink} label={`Open ${campaign.name}`} onClick={() => onOpenCampaign(campaign)} /></>,
    }] : []),
    { term: "Transaction ID", value: <>{tx.id}<IconButton size="xs" icon={Copy} label="Copy transaction ID" onClick={copyId} /></> },
  ];

  return (
    <>
      <div className="flex items-center justify-between border-b border-ds-border-default py-5 pl-6 pr-4">
        <DialogPrimitive.Title className="m-0 text-ds-heading-md">{KIND_TITLE[kind]}</DialogPrimitive.Title>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </div>
      <div className="flex flex-1 flex-col overflow-auto">
        <div className="px-6 pb-2 pt-6">
          <BigAmount
            text={mask(fmtSigned(amount, dir))}
            className={cn("text-[32px] font-semibold leading-10 tracking-[-0.01em]",
              dir > 0 ? "text-ds-text-success" : dir === 0 ? "text-ds-text-tertiary" : "text-ds-text-primary")}
          />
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
        <div className="flex flex-col gap-3 border-t border-ds-border-subtle p-6">
          <h3 className="m-0 text-ds-heading-sm">Activity</h3>
          <ol className="m-0 list-none p-0">
            <li className="grid grid-cols-[32px_minmax(0,1fr)] items-start gap-x-3">
              <span className={cn("grid size-8 place-items-center rounded-ds-md",
                ev.tone === "ok" ? "bg-ds-surface-success text-ds-text-success" : "bg-ds-surface-muted text-ds-text-secondary")}>
                <ev.icon className="size-4" aria-hidden="true" />
              </span>
              <span>
                <b className="flex min-h-8 items-center text-ds-label-md">{ev.title}</b>
                <p className="m-0 text-ds-body-md text-ds-text-secondary">{ev.text}</p>
                <time dateTime={tx.created_at} className="mt-2 block text-ds-body-sm tabular-nums text-ds-text-tertiary">{fmtStamp(tx.created_at)}</time>
              </span>
            </li>
          </ol>
        </div>
      </div>
    </>
  );
}
