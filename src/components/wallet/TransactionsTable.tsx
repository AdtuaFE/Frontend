import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { campaignMoney, type Booking, type Campaign } from "@/components/campaigns/campaignData";
import { BigAmount, Card, IconButton, InfoLabel, StatusChip, WalletButton } from "./WalletBits";
import { CampaignFilter, DateFilterChip } from "./WalletFilters";
import { ExportDialog } from "./ExportDialog";
import { FILL, KIND_ICON, chipCn, cn, itemCn, menuCn, pct } from "./walletStyles";
import { tdCn, thCn } from "./FundsByCampaign";
import {
  KIND_FILTER_LABEL, KIND_LABEL, KIND_ORDER, TX_STATUS_LOOK, TX_STATUS_ORDER, dateFilterLabel, dateRange, fmtAvailable, fmtShortDate, fmtSigned, fmtUsd,
  campaignSummary, inDateRange, txAmount, txDirection, transactionsCsv, txKind, txSummary,
  type CancelBreakdown, type DateFilter, type TxKind, type TxStatus, type TxStatusKey, type WalletTx,
} from "./walletData";

export type TxInfo = {
  title: string;
  sub?: string;
  campaign?: Campaign;
  campaignName?: string;
  screen?: string;
  bookingId: number | null;
  booking?: Booking;
  status: { table?: TxStatus; panel: TxStatus };
  balanceAfter?: number;
  reason?: string;
  breakdown?: CancelBreakdown;
};

export const BALANCE_TIP = "Your available balance after this transaction. Money on hold or booked isn't included.";
const NET_BOOKED_TIP = "Booked for this campaign minus what came back to your balance. Includes ads that haven't played yet.";

const PAGE_SIZES = [10, 25, 50];

export function TransactionsTable({ txs, campaigns, bookings, info, mask, openId, onOpen }: {
  txs: WalletTx[];
  campaigns: Campaign[];
  bookings: Booking[];
  info: (t: WalletTx) => TxInfo;
  mask: (s: string) => string;
  openId: number | null;
  onOpen: (t: WalletTx) => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [campaignId, setCampaignId] = useState<number | null>(null);
  const [kind, setKind] = useState<TxKind | "all">("all");
  const [status, setStatus] = useState<TxStatusKey | null>(null);
  const [date, setDate] = useState<DateFilter>({ preset: "all" });
  const [exporting, setExporting] = useState(false);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [page, setPage] = useState(0);

  const infoById = useMemo(() => new Map(txs.map(t => [t.id, info(t)])), [txs, info]);
  const get = (t: WalletTx) => infoById.get(t.id) ?? info(t);

  // Only campaigns that some transaction can be traced back to are worth filtering by.
  const filterable = useMemo(() => {
    const ids = new Set(txs.map(t => infoById.get(t.id)?.campaign?.id).filter((id): id is number => id != null));
    return campaigns.filter(c => ids.has(c.id));
  }, [txs, campaigns, infoById]);
  const campaign = campaigns.find(c => c.id === campaignId) ?? null;
  const statusesPresent = TX_STATUS_ORDER.filter(s => txs.some(t => infoById.get(t.id)?.status.table?.key === s));

  const q = query.trim().toLowerCase();
  const range = dateRange(date);
  const matches = (t: WalletTx) => {
    const i = get(t);
    if (campaignId != null && i.campaign?.id !== campaignId) return false;
    if (!inDateRange(t.created_at, range)) return false;
    if (!q) return true;
    const st = i.status.table ? TX_STATUS_LOOK[i.status.table.key].label : undefined;
    return [i.title, i.sub, i.campaignName, KIND_LABEL[txKind(t)], st, String(t.id)].some(s => s?.toLowerCase().includes(q));
  };
  const beforeType = txs.filter(matches);
  const byFilters = status == null ? beforeType : beforeType.filter(t => get(t).status.table?.key === status);
  const counts = Object.fromEntries(KIND_ORDER.map(k => [k, byFilters.filter(t => txKind(t) === k).length])) as Record<TxKind, number>;
  const rows = kind === "all" ? byFilters : byFilters.filter(t => txKind(t) === kind);
  const filtered = q !== "" || campaignId != null || status != null || date.preset !== "all";

  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  useEffect(() => { setPage(0); }, [q, campaignId, kind, status, pageSize, date]);
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * pageSize, (current + 1) * pageSize);

  const clear = () => { setQuery(""); setCampaignId(null); setKind("all"); setStatus(null); setDate({ preset: "all" }); };
  const sum = txSummary(rows);
  const bookedSum = campaignSummary(beforeType);
  const showBalance = !campaign;

  return (
    <section aria-label="Transactions">
      <ExportDialog open={exporting} onOpenChange={setExporting} count={rows.length} dateLabel={dateFilterLabel(date)}
        buildCsv={() => transactionsCsv(rows, get, t => get(t).campaignName,
          t => { const s = get(t).status.table; return s && TX_STATUS_LOOK[s.key].label; },
          t => get(t).balanceAfter)} />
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
        <StatusFilter options={statusesPresent} value={status} onChange={setStatus} />
        {filtered && <WalletButton variant="tertiary" size="sm" onClick={clear}>Clear filters</WalletButton>}
        <span className="flex-1" />
        <WalletButton size="sm" lead disabled={rows.length === 0} onClick={() => setExporting(true)}>
          <Download aria-hidden="true" />Export
        </WalletButton>
      </div>

      <div role="group" aria-label="Filter by type" className="mb-4 inline-flex overflow-hidden rounded-ds-md border border-ds-border-subtle">
        <SegButton on={kind === "all"} onClick={() => setKind("all")} label="All" count={byFilters.length} />
        {KIND_ORDER.filter(k => counts[k] > 0).map(k => (
          <SegButton key={k} on={kind === k} onClick={() => setKind(k)} label={KIND_FILTER_LABEL[k]} count={counts[k]} />
        ))}
      </div>

      {rows.length > 0 && (campaign ? (
        <div className="mb-4 flex flex-wrap gap-10">
          <Stat label="Booked" value={mask(fmtUsd(bookedSum.booked))} />
          <Stat label="Returned" value={mask(fmtUsd(bookedSum.returned))} tone="in" />
          <Stat label={<InfoLabel label="Net booked" tip={NET_BOOKED_TIP} align="start" />} value={mask(fmtSigned(Math.abs(bookedSum.net), bookedSum.net < 0 ? -1 : 0))} />
        </div>
      ) : (
        <div className="mb-4 flex flex-wrap gap-10">
          <Stat label="Money in" value={mask(fmtUsd(sum.moneyIn))} tone="in" />
          <Stat label="Money out" value={mask(fmtSigned(sum.moneyOut, -1))} />
          <Stat label="Net change" value={mask(fmtSigned(Math.abs(sum.net), sum.net > 0 ? 1 : sum.net < 0 ? -1 : 0))} />
        </div>
      ))}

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
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr>
                    <th className={cn(thCn, "w-[88px]")}>Date</th>
                    <th className={thCn}>Description</th>
                    <th className={cn(thCn, "w-[120px]")}>Type</th>
                    <th className={cn(thCn, "w-[132px]")}>Status</th>
                    <th className={cn(thCn, "w-[112px] text-right")}>Amount</th>
                    {showBalance && <th className={cn(thCn, "w-[120px] text-right")}><InfoLabel label="Balance" tip={BALANCE_TIP} /></th>}
                    <th className={cn(thCn, "w-6")}><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t, idx) => {
                    const k = txKind(t), d = get(t), dir = txDirection(t), Icon = KIND_ICON[k];
                    const last = idx === shown.length - 1;
                    return (
                      <tr
                        key={t.id}
                        tabIndex={0}
                        aria-label={`${KIND_LABEL[k]}, ${d.title}, ${mask(fmtSigned(txAmount(t), dir))}`}
                        onClick={() => onOpen(t)}
                        onKeyDown={e => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(t); }
                        }}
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
                        <td className={tdCn} onClick={e => d.status.table?.tip && e.stopPropagation()}>
                          {d.status.table && <StatusChip status={d.status.table.key} tip={d.status.table.tip && mask(d.status.table.tip)} />}
                        </td>
                        <td className={cn(tdCn, "whitespace-nowrap text-right tabular-nums",
                          dir === 0 ? "text-ds-text-tertiary" : "text-ds-label-md", dir > 0 ? "text-ds-text-success" : dir < 0 && "text-ds-text-primary")}>
                          {mask(fmtSigned(txAmount(t), dir))}
                        </td>
                        {showBalance && (
                          <td className={cn(tdCn, "whitespace-nowrap text-right tabular-nums")}>
                            {d.balanceAfter == null ? "-" : mask(fmtAvailable(d.balanceAfter))}
                          </td>
                        )}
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

function StatusFilter({ options, value, onChange }: {
  options: TxStatusKey[];
  value: TxStatusKey | null;
  onChange: (s: TxStatusKey | null) => void;
}) {
  if (options.length === 0 && value == null) {
    return (
      <button type="button" disabled className={cn(chipCn(false), "cursor-not-allowed border-ds-border-default text-ds-text-disabled hover:bg-ds-surface-page hover:text-ds-text-disabled")}>
        Status<ChevronDown className="size-4" aria-hidden="true" />
      </button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={chipCn(value != null)}>
          {value ? `Status: ${TX_STATUS_LOOK[value].label}` : "Status"}<ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={menuCn}>
        <DropdownMenuItem onSelect={() => onChange(null)} className={itemCn}>
          <Check className={cn("size-4", value == null ? "opacity-100" : "opacity-0")} aria-hidden="true" />
          Any status
        </DropdownMenuItem>
        {options.map(s => (
          <DropdownMenuItem key={s} onSelect={() => onChange(s)} className={itemCn}>
            <Check className={cn("size-4", value === s ? "opacity-100" : "opacity-0")} aria-hidden="true" />
            {TX_STATUS_LOOK[s].label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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
        aria-label={`Budget ${mask(fmtUsd(budget))}: spent ${mask(fmtUsd(m.spent))}, booked ${mask(fmtUsd(m.booked))}, on hold ${mask(fmtUsd(m.waiting))}, left to spend ${mask(fmtUsd(m.left))}`}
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
