import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { campaignMoney, type Booking, type Campaign } from "@/components/campaigns/campaignData";
import { BigAmount, Card, IconButton, WalletButton } from "./WalletBits";
import { CampaignFilter, DateFilterChip } from "./WalletFilters";
import { ExportDialog } from "./ExportDialog";
import { FILL, KIND_ICON, cn, pct } from "./walletStyles";
import { tdCn, thCn } from "./FundsByCampaign";
import {
  KIND_FILTER_LABEL, KIND_LABEL, KIND_ORDER, dateFilterLabel, dateRange, fmtShortDate, fmtSigned, fmtUsd, inDateRange, txAmount, txDirection,
  transactionsCsv, txKind, txSummary, type DateFilter, type TxKind, type WalletTx,
} from "./walletData";

/** What a transaction row says in its Description cell. */
export type TxDescription = { title: string; sub?: string };

const PAGE_SIZES = [10, 25, 50];

export function TransactionsTable({ txs, campaigns, bookings, describe, campaignOf, mask, openId, onOpen }: {
  txs: WalletTx[];
  campaigns: Campaign[];
  bookings: Booking[];
  describe: (t: WalletTx) => TxDescription;
  campaignOf: (t: WalletTx) => Campaign | undefined;
  mask: (s: string) => string;
  openId: number | null;
  onOpen: (t: WalletTx) => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [campaignId, setCampaignId] = useState<number | null>(null);
  const [kind, setKind] = useState<TxKind | "all">("all");
  const [date, setDate] = useState<DateFilter>({ preset: "all" });
  const [exporting, setExporting] = useState(false);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [page, setPage] = useState(0);

  // Only campaigns that some transaction can be traced back to are worth filtering by.
  const filterable = useMemo(() => {
    const ids = new Set(txs.map(t => campaignOf(t)?.id).filter((id): id is number => id != null));
    return campaigns.filter(c => ids.has(c.id));
  }, [txs, campaigns, campaignOf]);
  const campaign = campaigns.find(c => c.id === campaignId) ?? null;

  const q = query.trim().toLowerCase();
  const range = dateRange(date);
  const byCampaignAndSearch = txs.filter(t => {
    if (campaignId != null && campaignOf(t)?.id !== campaignId) return false;
    if (!inDateRange(t.created_at, range)) return false;
    if (!q) return true;
    const d = describe(t);
    return [d.title, d.sub, KIND_LABEL[txKind(t)], String(t.id)].some(s => s?.toLowerCase().includes(q));
  });
  const counts = Object.fromEntries(KIND_ORDER.map(k => [k, byCampaignAndSearch.filter(t => txKind(t) === k).length])) as Record<TxKind, number>;
  const rows = kind === "all" ? byCampaignAndSearch : byCampaignAndSearch.filter(t => txKind(t) === kind);
  const filtered = q !== "" || campaignId != null || date.preset !== "all";

  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  useEffect(() => { setPage(0); }, [q, campaignId, kind, pageSize, date]);
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * pageSize, (current + 1) * pageSize);

  const clear = () => { setQuery(""); setCampaignId(null); setKind("all"); setDate({ preset: "all" }); };
  const sum = txSummary(rows);

  return (
    <section aria-label="Transactions">
      <ExportDialog open={exporting} onOpenChange={setExporting} count={rows.length} dateLabel={dateFilterLabel(date)}
        buildCsv={() => transactionsCsv(rows, describe, t => campaignOf(t)?.name)} />
      <h2 className="mb-3 text-ds-heading-sm text-ds-text-primary">Transactions</h2>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-[220px] flex-[0_1_300px] items-center gap-2 rounded-ds-md border border-ds-border-input px-3 focus-within:border-ds-border-focus focus-within:shadow-[0_0_0_1px_theme(colors.ds.border-focus)]">
          <Search className="size-4 shrink-0 text-ds-text-tertiary" aria-hidden="true" />
          <span className="sr-only">Search transactions</span>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search transactions"
            className="min-w-0 flex-1 bg-transparent text-ds-body-md text-ds-text-primary outline-none placeholder:text-ds-text-tertiary"
          />
        </label>
        <CampaignFilter campaigns={filterable} value={campaign} onChange={setCampaignId} />
        <DateFilterChip value={date} onChange={setDate} />
        {filtered && <WalletButton variant="tertiary" size="sm" onClick={clear}>Clear filters</WalletButton>}
        <span className="flex-1" />
        <WalletButton size="sm" lead disabled={rows.length === 0} onClick={() => setExporting(true)}>
          <Download aria-hidden="true" />Export
        </WalletButton>
      </div>

      <div role="group" aria-label="Filter by type" className="mb-4 inline-flex overflow-hidden rounded-ds-md border border-ds-border-subtle">
        <SegButton on={kind === "all"} onClick={() => setKind("all")} label="All" count={byCampaignAndSearch.length} />
        {KIND_ORDER.filter(k => counts[k] > 0).map(k => (
          <SegButton key={k} on={kind === k} onClick={() => setKind(k)} label={KIND_FILTER_LABEL[k]} count={counts[k]} />
        ))}
      </div>

      {/* Holds aren't linked to a booking yet, so per-campaign money in and out would leave them out.
          The campaign's budget card below shows its real spent, booked and on hold instead. */}
      {rows.length > 0 && !campaign && (
        <div className="mb-4 flex flex-wrap gap-10">
          <Stat label="Money in" value={mask(fmtUsd(sum.moneyIn))} tone="in" />
          <Stat label="Money out" value={mask(fmtSigned(sum.moneyOut, -1))} />
          <Stat label="Net change" value={mask(fmtSigned(Math.abs(sum.net), sum.net > 0 ? 1 : sum.net < 0 ? -1 : 0))} />
        </div>
      )}

      {campaign && (
        <CampaignBudget campaign={campaign} bookings={bookings.filter(b => b.campaign_id === campaign.id)} mask={mask}
          onView={() => navigate(`/campaigns/${campaign.id}`)} />
      )}

      <div className="overflow-hidden rounded-ds-lg border border-ds-border-default bg-ds-surface-page">
        {rows.length === 0 ? (
          <div className="flex flex-col items-start gap-2 px-6 py-10">
            {txs.length === 0 ? (
              <>
                <h3 className="m-0 text-ds-heading-sm">No transactions yet</h3>
                <p className="m-0 max-w-[52ch] text-ds-body-md text-ds-text-secondary">Money you add, hold for booking requests or get back shows up here.</p>
              </>
            ) : (
              <>
                <h3 className="m-0 text-ds-heading-sm">No results</h3>
                <p className="m-0 mb-2 max-w-[52ch] text-ds-body-md text-ds-text-secondary">
                  {q ? `No transactions match "${query.trim()}". Try a different search or change the filters.` : "No transactions match these filters."}
                </p>
                <WalletButton size="sm" onClick={clear}>Clear filters</WalletButton>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse">
                <thead>
                  <tr>
                    <th className={cn(thCn, "w-[88px]")}>Date</th>
                    <th className={thCn}>Description</th>
                    <th className={cn(thCn, "w-[120px]")}>Type</th>
                    <th className={cn(thCn, "w-[112px] text-right")}>Amount</th>
                    <th className={cn(thCn, "w-6")}><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t, i) => {
                    const k = txKind(t), d = describe(t), dir = txDirection(t), Icon = KIND_ICON[k];
                    const last = i === shown.length - 1;
                    return (
                      <tr
                        key={t.id}
                        tabIndex={0}
                        aria-label={`${KIND_LABEL[k]}, ${d.title}, ${fmtSigned(txAmount(t), dir)}`}
                        onClick={() => onOpen(t)}
                        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(t); } }}
                        className={cn(
                          "cursor-pointer outline-none [&:hover>td]:bg-ds-surface-subtle [&:focus-visible>td]:bg-ds-surface-subtle",
                          openId === t.id && "[&>td]:bg-ds-surface-subtle",
                          last && "[&>td]:border-b-0",
                        )}>
                        <td className={cn(tdCn, "whitespace-nowrap")}>{fmtShortDate(t.created_at)}</td>
                        <td className={tdCn}>
                          <b className="block text-ds-label-md text-ds-text-primary">{d.title}</b>
                          {d.sub && <span className="mt-1 block text-ds-body-sm text-ds-text-tertiary">{d.sub}</span>}
                        </td>
                        <td className={tdCn}>
                          <span className="inline-flex items-center gap-2 whitespace-nowrap text-ds-text-secondary">
                            <Icon className="size-4 text-ds-text-tertiary" aria-hidden="true" />{KIND_LABEL[k]}
                          </span>
                        </td>
                        <td className={cn(tdCn, "whitespace-nowrap text-right tabular-nums",
                          dir === 0 ? "text-ds-text-tertiary" : "text-ds-label-md", dir > 0 ? "text-ds-text-success" : dir < 0 && "text-ds-text-primary")}>
                          {mask(fmtSigned(txAmount(t), dir))}
                        </td>
                        <td className={cn(tdCn, "w-6 pl-0 text-ds-text-tertiary")}><ChevronRight className="size-4" aria-hidden="true" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ds-border-default px-4 py-3 text-ds-body-sm text-ds-text-tertiary">
              <span className="flex items-center gap-2">
                {current * pageSize + 1} to {Math.min(rows.length, (current + 1) * pageSize)} of {rows.length} {rows.length === 1 ? "transaction" : "transactions"}
                {pages > 1 && (
                  <span className="flex items-center">
                    <IconButton size="sm" icon={ChevronLeft} label="Previous page" disabled={current === 0}
                      onClick={() => setPage(current - 1)} className="disabled:pointer-events-none disabled:text-ds-text-disabled" />
                    <IconButton size="sm" icon={ChevronRight} label="Next page" disabled={current >= pages - 1}
                      onClick={() => setPage(current + 1)} className="disabled:pointer-events-none disabled:text-ds-text-disabled" />
                  </span>
                )}
              </span>
              <span className="flex items-center gap-2">
                <span>Rows per page</span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <WalletButton size="sm" className="pr-2">{pageSize}<ChevronDown aria-hidden="true" /></WalletButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[80px] rounded-ds-md border-ds-border-default shadow-ds-popover">
                    {PAGE_SIZES.map(n => (
                      <DropdownMenuItem key={n} onSelect={() => setPageSize(n)} className="text-sm leading-5 text-ds-text-primary">{n}</DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function SegButton({ on, onClick, label, count }: { on: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-8 items-center gap-2 whitespace-nowrap px-2 text-ds-body-md [&+&]:border-l [&+&]:border-ds-border-subtle",
        "focus-visible:relative focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-border-focus",
        on ? "bg-ds-surface-subtle font-medium text-ds-text-secondary" : "bg-ds-surface-page text-ds-text-tertiary",
      )}>
      {label}
      <span className="inline-grid h-5 min-w-5 place-items-center rounded-ds-full bg-ds-surface-muted px-1 text-ds-caption tabular-nums text-ds-text-secondary">{count}</span>
    </button>
  );
}

function Stat({ label, value, tone }: { label: ReactNode; value: string; tone?: "in" }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-ds-body-sm text-ds-text-tertiary">{label}</span>
      <b className={cn("text-ds-heading-md tabular-nums", tone === "in" ? "text-ds-text-success" : "text-ds-text-primary")}>{value}</b>
    </div>
  );
}

/** The campaign's budget bar, the same pieces as on the campaign page. */
function CampaignBudget({ campaign, bookings, mask, onView }: {
  campaign: Campaign; bookings: Booking[]; mask: (s: string) => string; onView: () => void;
}) {
  const budget = Number(campaign.total_budget) || 0;
  const m = campaignMoney(budget, bookings);
  const scale = Math.max(budget, m.spent + m.booked + m.waiting);
  const legend = [
    { fill: FILL.spent, label: "Spent", value: m.spent },
    { fill: FILL.booked, label: "Booked", value: m.booked },
    { fill: FILL.hold, label: "On hold", value: m.waiting },
    { fill: FILL.left, label: "Left to spend", value: m.left },
  ];
  return (
    <Card className="mb-4 px-6 py-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-ds-body-md text-ds-text-secondary">Budget</div>
          <BigAmount text={mask(fmtUsd(budget))} className="mt-1 block text-[32px] font-semibold leading-10 tracking-[-0.01em] text-ds-text-primary" />
        </div>
        <WalletButton variant="tertiary" onClick={onView}>View campaign</WalletButton>
      </div>
      <div
        role="img"
        aria-label={`Budget ${fmtUsd(budget)}: spent ${fmtUsd(m.spent)}, booked ${fmtUsd(m.booked)}, on hold ${fmtUsd(m.waiting)}, left to spend ${fmtUsd(m.left)}`}
        className="mb-4 mt-5 flex h-3 overflow-hidden rounded-ds-md bg-ds-budget-left">
        <i className={cn("block h-full", FILL.spent)} style={{ width: pct(m.spent, scale) }} />
        <i className={cn("block h-full", FILL.booked)} style={{ width: pct(m.booked, scale) }} />
        <i className={cn("block h-full", FILL.hold)} style={{ width: pct(m.waiting, scale) }} />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
        {legend.map(l => (
          <div key={l.label} className="grid grid-cols-[12px_1fr] items-center gap-x-2 gap-y-1">
            <i className={cn("size-3 rounded-ds-sm", l.fill)} aria-hidden="true" />
            <span className="text-ds-body-md text-ds-text-secondary">{l.label}</span>
            <b className="col-start-2 text-ds-heading-md tabular-nums text-ds-text-primary">{mask(fmtUsd(l.value))}</b>
          </div>
        ))}
      </div>
    </Card>
  );
}
