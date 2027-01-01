import { TriangleAlert } from "lucide-react";
import { floorCents } from "@/lib/money";
import { BigAmount, Card } from "./WalletBits";
import { FILL, cn, pct } from "./walletStyles";
import { fmtAvailable, fmtUsd, type WalletTotals } from "./walletData";

/** Total balance headline, a bar split into booked and on hold, and a legend that adds up to it. */
export function BalanceCard({ totals, mask }: { totals: WalletTotals; mask: (s: string) => string }) {
  const { available, onHold, booked, spent, total, estimated } = totals;
  const spendable = floorCents(available);
  const warn = spendable <= 0 && total > 0;
  const availNote = spendable > 0
    ? "Ready for new booking requests"
    : warn ? "Not enough to book new screens" : "Add funds to send booking requests";
  const est = estimated ? " Estimated from your booking dates for now." : "";

  return (
    <Card aria-label="Balance" className="flex flex-col gap-6 p-6">
      <div>
        <div className="text-ds-body-md text-ds-text-secondary">Total balance</div>
        <BigAmount text={mask(fmtUsd(total))} className="mt-1 block text-ds-stat-xl text-ds-text-primary" />
        <div
          role="img"
          aria-label={`Total balance ${mask(fmtUsd(total))}: available ${mask(fmtAvailable(available))}, on hold ${mask(fmtUsd(onHold))}, booked ${mask(fmtUsd(booked))}`}
          className="mt-5 flex h-3 overflow-hidden rounded-ds-md bg-ds-budget-left">
          <i className={cn("block h-full", FILL.booked)} style={{ width: pct(booked, total) }} />
          <i className={cn("block h-full", FILL.hold)} style={{ width: pct(onHold, total) }} />
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 min-[761px]:grid-cols-2 min-[761px]:gap-6 min-[1100px]:grid-cols-4">
        <LegendRow fill={FILL.left} label="Available" amount={mask(fmtAvailable(available))} amountClass={warn ? "text-ds-text-warning" : undefined}
          note={availNote} noteWarn={warn} />
        <LegendRow fill={FILL.hold} label="On hold" amount={mask(fmtUsd(onHold))}
          note="Returns to your balance if a broadcaster declines or doesn't answer within 48 hours" />
        <LegendRow fill={FILL.booked} label="Booked" amount={mask(fmtUsd(booked))} note={`Paid to broadcasters as your ads play.${est}`} />
        <LegendRow fill={FILL.spent} label="Spent" amount={mask(fmtUsd(spent))}
          note={`Paid to broadcasters for ads that already played. Not part of your balance.${est}`} />
      </div>
    </Card>
  );
}

function LegendRow({ fill, label, amount, amountClass, note, noteWarn }: {
  fill: string; label: string; amount: string; amountClass?: string; note: string; noteWarn?: boolean;
}) {
  return (
    <div className="grid grid-cols-[12px_minmax(0,1fr)] content-start items-center gap-x-2 gap-y-1">
      <i className={cn("size-3 rounded-ds-sm", fill)} aria-hidden="true" />
      <b className="text-ds-body-md text-ds-text-secondary">{label}</b>
      <em className={cn("col-start-2 not-italic text-ds-heading-md tabular-nums text-ds-text-primary", amountClass)}>{amount}</em>
      <small className={cn(
        "col-start-2 max-w-[40ch]",
        noteWarn ? "flex items-center gap-1 text-ds-label-sm text-ds-text-warning" : "text-ds-body-sm text-ds-text-tertiary",
      )}>
        {noteWarn && <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />}
        {note}
      </small>
    </div>
  );
}
