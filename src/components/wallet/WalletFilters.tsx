import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import type { Campaign } from "@/components/campaigns/campaignData";
import { WalletButton, WalletTooltipContent } from "./WalletBits";
import { cn } from "./walletStyles";
import { DATE_PRESETS, dateFilterLabel, type DateFilter } from "./walletData";

/** The design system's filter chip: white with a strong border, brand-tinted once a value is set. */
const chipCn = (set: boolean) => cn(
  "inline-flex h-8 items-center gap-1 rounded-ds-full border pl-4 pr-2 text-ds-body-md transition-colors",
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus",
  set
    ? "border-ds-border-brand bg-ds-surface-brand-subtle text-ds-text-brand"
    : "border-ds-border-strong bg-ds-surface-page text-ds-text-secondary hover:bg-ds-surface-subtle hover:text-ds-text-primary",
);

const menuCn = "min-w-[220px] rounded-ds-md border-ds-border-default shadow-ds-popover";
const itemCn = "gap-2 text-sm leading-5 text-ds-text-primary";

/** Campaign filter. Always shown; turned off with a reason when no transaction names a campaign. */
export function CampaignFilter({ campaigns, value, onChange }: {
  campaigns: Campaign[];
  value: Campaign | null;
  onChange: (id: number | null) => void;
}) {
  if (campaigns.length === 0) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-disabled="true" onClick={e => e.preventDefault()}
            className={cn(chipCn(false), "cursor-not-allowed border-ds-border-default text-ds-text-disabled hover:bg-ds-surface-page hover:text-ds-text-disabled")}>
            Campaign<ChevronDown className="size-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <WalletTooltipContent align="start">
          None of your transactions are linked to a campaign yet.
        </WalletTooltipContent>
      </Tooltip>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={chipCn(value != null)}>
          {value?.name ?? "Campaign"}<ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={menuCn}>
        <DropdownMenuItem onSelect={() => onChange(null)} className={itemCn}>
          <Check className={cn("size-4", value == null ? "opacity-100" : "opacity-0")} aria-hidden="true" />
          All campaigns
        </DropdownMenuItem>
        {campaigns.map(c => (
          <DropdownMenuItem key={c.id} onSelect={() => onChange(c.id)} className={itemCn}>
            <Check className={cn("size-4", value?.id === c.id ? "opacity-100" : "opacity-0")} aria-hidden="true" />
            {c.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Date filter: preset windows, or a custom range picked on the calendar the app already uses. */
export function DateFilterChip({ value, onChange }: { value: DateFilter; onChange: (f: DateFilter) => void }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [range, setRange] = useState<DateRange | undefined>(
    value.preset === "custom" && value.from ? { from: value.from, to: value.to } : undefined,
  );
  const today = new Date();

  const pick = (preset: DateFilter["preset"]) => {
    if (preset === "custom") { setCustom(true); return; }
    onChange({ preset });
    setOpen(false);
  };
  const apply = () => {
    if (!range?.from) return;
    onChange({ preset: "custom", from: range.from, to: range.to ?? range.from });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={o => { setOpen(o); if (o) setCustom(value.preset === "custom"); }}>
      <PopoverTrigger asChild>
        <button type="button" className={chipCn(value.preset !== "all")}>
          Date: {dateFilterLabel(value)}<ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto rounded-ds-md border-ds-border-default p-1 shadow-ds-popover">
        <div role="listbox" aria-label="Date range" className="flex min-w-[220px] flex-col">
          {DATE_PRESETS.map(p => {
            const on = p.key === "custom" ? custom : !custom && value.preset === p.key;
            return (
              <button key={p.key} type="button" role="option" aria-selected={on} onClick={() => pick(p.key)}
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm leading-5 text-ds-text-primary outline-none hover:bg-ds-surface-subtle focus-visible:bg-ds-surface-subtle">
                <Check className={cn("size-4", on ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                {p.label}
              </button>
            );
          })}
        </div>
        {custom && (
          <div className="border-t border-ds-border-default">
            <Calendar
              mode="range"
              numberOfMonths={1}
              selected={range}
              onSelect={setRange}
              defaultMonth={range?.from ?? today}
              disabled={{ after: today }}
              initialFocus
            />
            <div className="flex items-center justify-end gap-2 px-3 pb-3">
              <WalletButton size="sm" onClick={() => setCustom(false)}>Back</WalletButton>
              <WalletButton size="sm" variant="primary" disabled={!range?.from} onClick={apply}>Apply</WalletButton>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
