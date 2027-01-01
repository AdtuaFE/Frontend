import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { cn } from "./walletStyles";
import { InfoLabel } from "./WalletBits";
import { fmtUsd, sumFunds, type CampaignFunds } from "./walletData";

export const SPENT_TIP = "Paid to broadcasters for ads that already played.";

export const thCn = "whitespace-nowrap border-b border-ds-border-default bg-ds-surface-subtle px-4 py-3 text-left text-ds-label-sm text-ds-text-tertiary";
export const tdCn = "border-b border-ds-border-subtle p-4 text-ds-body-md text-ds-text-secondary";

/** Spent, booked and on hold per campaign, with a total row. Rows open the campaign. */
export function FundsByCampaign({ rows, mask }: { rows: CampaignFunds[]; mask: (s: string) => string }) {
  const navigate = useNavigate();
  if (rows.length === 0) return null;
  const tot = sumFunds(rows);
  const money = (n: number) => (n > 0 ? mask(fmtUsd(n)) : "-");
  const muted = (n: number) => (n > 0 ? "" : "text-ds-text-tertiary");

  return (
    <section>
      <h2 className="mb-3 text-ds-heading-sm text-ds-text-primary">Funds by campaign</h2>
      <div className="overflow-x-auto rounded-ds-lg border border-ds-border-default bg-ds-surface-page">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={thCn}>Campaign</th>
              <th className={cn(thCn, "text-right")}><InfoLabel label="Spent" tip={SPENT_TIP} /></th>
              <th className={cn(thCn, "text-right")}>Booked</th>
              <th className={cn(thCn, "text-right")}>On hold</th>
              <th className={cn(thCn, "text-right")}>Total</th>
              <th className={cn(thCn, "w-10")}><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr
                key={r.campaign.id}
                tabIndex={0}
                aria-label={`Open ${r.campaign.name}`}
                onClick={() => navigate(`/campaigns/${r.campaign.id}`)}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/campaigns/${r.campaign.id}`); } }}
                className="cursor-pointer outline-none [&:hover>td]:bg-ds-surface-subtle [&:focus-visible>td]:bg-ds-surface-subtle">
                <td className={cn(tdCn, "text-ds-label-md text-ds-text-primary")}>{r.campaign.name}</td>
                <td className={cn(tdCn, "text-right tabular-nums", muted(r.spent))}>{money(r.spent)}</td>
                <td className={cn(tdCn, "text-right tabular-nums", muted(r.booked))}>{money(r.booked)}</td>
                <td className={cn(tdCn, "text-right tabular-nums", muted(r.onHold))}>{money(r.onHold)}</td>
                <td className={cn(tdCn, "text-right text-ds-label-md tabular-nums text-ds-text-primary")}>{mask(fmtUsd(r.total))}</td>
                <td className={cn(tdCn, "w-6 pl-0 text-ds-text-tertiary")}><ChevronRight className="size-4" aria-hidden="true" /></td>
              </tr>
            ))}
            <tr className="[&>td]:border-b-0 [&>td]:border-t [&>td]:border-ds-border-default [&>td]:bg-ds-surface-subtle [&>td]:text-ds-label-md [&>td]:text-ds-text-primary">
              <td className={tdCn}>Total</td>
              <td className={cn(tdCn, "text-right tabular-nums", muted(tot.spent))}>{money(tot.spent)}</td>
              <td className={cn(tdCn, "text-right tabular-nums", muted(tot.booked))}>{money(tot.booked)}</td>
              <td className={cn(tdCn, "text-right tabular-nums", muted(tot.onHold))}>{money(tot.onHold)}</td>
              <td className={cn(tdCn, "text-right tabular-nums")}>{mask(fmtUsd(tot.total))}</td>
              <td className={tdCn} />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
