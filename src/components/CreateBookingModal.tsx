import { FormEvent, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { refreshActionItems } from "@/lib/actions";
import { spotsFor } from "@/lib/creative";
import { useDebounced } from "@/hooks/use-debounced";
import { fmtMoney } from "@/components/campaigns/campaignData";
import { fmtPrice } from "@/components/browse/browseData";
import { floorCents } from "@/lib/money";
import { CreativePicker, type Creative } from "@/components/booking/CreativePicker";
import { WalletShortfall } from "@/components/booking/WalletShortfall";
import { useWalletAvailable } from "@/components/booking/useWalletAvailable";
import { toast } from "sonner";

type Screen = {
  id: number;
  space_id: number;
  label: string;
  is_active: boolean;
};

type Slot = {
  id: number;
  screen_id: number;
  day_of_week: number; // 1 = Monday .. 7 = Sunday
  label: string;
  start_time: string;
  end_time: string;
  est_impressions_per_playback: number;
  daily_capacity_playbacks: number;
  total_price: number; // price for the slot's whole day; per-play = total_price / daily_capacity_playbacks
};

// Earliest bookable start: today's UTC date + 3 calendar days (BE rule).
const minStartDate = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 3);
  return d.toISOString().split("T")[0];
};

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayName = (d: number) => DAY_NAMES[d] ?? `Day ${d}`;

export type SpaceInfo = {
  id: number;
  name: string;
  cpm: number;
  est_daily_impressions: number | null;
};

type Campaign = { id: number; name: string; status: string; start_date?: string; end_date?: string };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  space: SpaceInfo | null;
  /** Preselects this campaign and fills in its dates when the modal opens. */
  defaultCampaignId?: number;
};

const inputCn = "h-10 rounded-lg border-[#d7dce3] bg-white text-sm shadow-none focus-visible:ring-[#3a47c2]";
const inputErrCn = "h-10 rounded-lg border-red-400 bg-white text-sm shadow-none focus-visible:ring-red-400";
const FieldError = ({ msg }: { msg?: string }) =>
  msg ? <p className="mt-1 text-xs text-red-500">{msg}</p> : null;

const fmtTime = (t: string) => t.slice(0, 5);

type Simulation = { total_price: number };
type CreatedBooking = { id: number; total_price: number; price_adjusted?: boolean; measured_duration_seconds?: number };

export function CreateBookingModal({ open, onOpenChange, space, defaultCampaignId }: Props) {
  const queryClient = useQueryClient();
  const [campaignId, setCampaignId] = useState("");
  const [selectedSlots, setSelectedSlots] = useState<Record<number, string>>({});
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [creative, setCreative] = useState<Creative | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [walletShort, setWalletShort] = useState(false);

  const { data: campaigns = [] } = useQuery<Campaign[]>({
    queryKey: ["campaigns"],
    queryFn: () => api.get<Campaign[]>("/api/campaigns"),
    enabled: open,
  });

  const { data: screens = [], isLoading: screensLoading } = useQuery<Screen[]>({
    queryKey: ["space-screens", space?.id],
    queryFn: () => api.get<Screen[]>(`/api/spaces/${space!.id}/screens`),
    enabled: open && !!space?.id,
  });

  const slotQueries = useQueries({
    queries: screens.map(screen => ({
      queryKey: ["screen-slots", space?.id, screen.id],
      queryFn: () => api.get<Slot[]>(`/api/spaces/${space!.id}/screens/${screen.id}/slots`),
      enabled: open && !!space?.id,
    })),
  });
  const slots: Slot[] = slotQueries.flatMap(q => q.data ?? []);
  const slotsLoading = screensLoading || slotQueries.some(q => q.isLoading);

  const bookableCampaigns = campaigns.filter(c => c.status !== "archived");

  const walletAvailable = useWalletAvailable(open);

  useEffect(() => {
    if (!open) {
      setCampaignId(""); setSelectedSlots({}); setCreative(null);
      setStartDate(""); setEndDate(""); setErrors({}); setWalletShort(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !defaultCampaignId || campaignId) return;
    const c = campaigns.find(x => x.id === defaultCampaignId && x.status !== "archived");
    if (!c) return;
    setCampaignId(String(c.id));
    if (c.start_date && c.end_date) {
      const start = c.start_date > minStartDate() ? c.start_date : minStartDate();
      if (c.end_date >= start) { setStartDate(start); setEndDate(c.end_date); }
    }
  }, [open, defaultCampaignId, campaigns, campaignId]);

  // Auto-check when there's only one slot
  useEffect(() => {
    if (slots.length === 1) {
      setSelectedSlots(prev => Object.keys(prev).length === 0 ? { [slots[0].id]: "" } : prev);
    }
  }, [slots]);

  const clearError = (key: string) => setErrors(prev => ({ ...prev, [key]: "" }));

  const toggleSlot = (slotId: number) => {
    setSelectedSlots(prev => {
      if (slotId in prev) {
        const { [slotId]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [slotId]: "" };
    });
    clearError("slots");
  };

  const updateSlotPlaybacks = (slotId: number, value: string) => {
    setSelectedSlots(prev => ({ ...prev, [slotId]: value }));
    clearError("slots");
  };

  const selectedSlotEntries = Object.entries(selectedSlots);
  // A slot's capacity is counted in 15-second spots, so a longer video fits fewer plays a day.
  const spots = spotsFor(creative?.seconds ?? 15);
  const maxPlays = (slot: Slot) => Math.floor(slot.daily_capacity_playbacks / spots);

  // The server works out the price (it has the real per-day matching and capacity rules), so the
  // form asks it for a dry run whenever the inputs are complete. With no ad picked yet it prices
  // a 15-second ad.
  const readyToPrice = !!campaignId && !!startDate && startDate >= minStartDate() && !!endDate && endDate >= startDate
    && selectedSlotEntries.length > 0 && selectedSlotEntries.every(([, pb]) => Number(pb) >= 1);
  const simulateBody = readyToPrice ? JSON.stringify({
    campaign_id: Number(campaignId),
    space_id: space?.id,
    start_date: startDate,
    end_date: endDate,
    asset_duration_seconds: creative?.seconds ?? 15,
    slots: selectedSlotEntries.map(([id, pb]) => ({ slot_id: Number(id), play_count: Number(pb) })),
  }) : null;
  const debouncedBody = useDebounced(simulateBody, 400);
  const simulation = useQuery<Simulation>({
    queryKey: ["booking-simulate", debouncedBody],
    queryFn: () => api.post<Simulation>("/api/bookings/simulate", JSON.parse(debouncedBody!)),
    enabled: open && !!debouncedBody && debouncedBody === simulateBody,
    retry: false,
    placeholderData: prev => prev,
  });
  const price = readyToPrice && simulation.data ? Number(simulation.data.total_price) : null;
  const overBudget = price != null && walletAvailable != null && price > walletAvailable;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!campaignId) errs.campaignId = "Select a campaign";
    if (!creative) errs.creative = "Attach the ad you want to show";
    if (selectedSlotEntries.length === 0) {
      errs.slots = "Select at least one time slot";
    } else {
      for (const [id, pb] of selectedSlotEntries) {
        const slot = slots.find(s => s.id === Number(id));
        if (!pb || Number(pb) < 1) { errs.slots = "Enter plays per day for each selected slot (min 1)"; break; }
        if (slot && Number(pb) > maxPlays(slot)) {
          errs.slots = `"${slot.label}" fits at most ${maxPlays(slot)} plays a day of this ad`; break;
        }
      }
    }
    if (!startDate) errs.startDate = "Start date is required";
    else if (startDate < minStartDate()) errs.startDate = "Start date must be at least 3 days from today";
    if (!endDate) errs.endDate = "End date is required";
    if (startDate && endDate && endDate < startDate) errs.endDate = "End date must be on or after start date";
    if (Object.keys(errs).length) { setErrors(errs); return; }

    setIsSubmitting(true);
    setWalletShort(false);
    try {
      const slotPayload = selectedSlotEntries.map(([id, pb]) => ({ slot_id: Number(id), play_count: Number(pb) }));
      let booking: CreatedBooking;
      if (creative!.kind === "pool") {
        booking = await api.post<CreatedBooking>("/api/bookings", {
          campaign_id: Number(campaignId),
          space_id: space!.id,
          start_date: startDate,
          end_date: endDate,
          campaign_asset_id: creative!.asset.id,
          slots: slotPayload,
        });
      } else {
        const form = new FormData();
        form.append("campaign_id", campaignId);
        form.append("space_id", String(space!.id));
        form.append("start_date", startDate);
        form.append("end_date", endDate);
        form.append("slots", JSON.stringify(slotPayload));
        form.append("asset", creative!.file);
        if (creative!.video) form.append("asset_duration_seconds", String(creative!.seconds));
        booking = await api.postMultipart<CreatedBooking>("/api/bookings", form);
      }
      refreshActionItems(queryClient);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["wallet"] }),
        queryClient.invalidateQueries({ queryKey: ["campaign-assets", Number(campaignId)] }),
      ]);
      onOpenChange(false);
      // The server measures the video itself and reprices if it differs from what the browser read.
      // The booking is already made at that point, so this just says so.
      toast.success("Booking request sent", booking.price_adjusted ? {
        description: `The price changed to ${fmtMoney(Number(booking.total_price))} because your video measured ${booking.measured_duration_seconds} seconds.`,
        duration: 10_000,
      } : undefined);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      if (/insufficient wallet balance/i.test(message)) {
        setWalletShort(true);
        void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      } else {
        if (creative?.kind === "pool" && /asset not found/i.test(message)) {
          setCreative(null);
          void queryClient.invalidateQueries({ queryKey: ["campaign-assets", Number(campaignId)] });
        }
        toast.error(message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Book a space</DialogTitle>
        </DialogHeader>

        {space && (
          <div className="rounded-lg bg-muted/50 px-4 py-3 text-sm">
            <p className="font-medium">{space.name}</p>
            <p className="text-muted-foreground mt-0.5">
              ${space.cpm} CPM
              {space.est_daily_impressions != null &&
                ` · ~${space.est_daily_impressions.toLocaleString()} daily impressions`}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 pt-1" noValidate>
          {/* Campaign */}
          <div className="space-y-1.5">
            <Label>Campaign <span className="text-red-500">*</span></Label>
            <Select value={campaignId} onValueChange={v => {
              setCampaignId(v);
              clearError("campaignId");
              if (creative?.kind === "pool" && creative.asset.campaign_id !== Number(v)) {
                setCreative(null);
              }
            }}>
              <SelectTrigger className={`h-10 rounded-lg text-sm ${errors.campaignId ? "border-red-400" : "border-[#d7dce3]"}`}>
                <SelectValue placeholder="Select a campaign" />
              </SelectTrigger>
              <SelectContent>
                {bookableCampaigns.length === 0 ? (
                  <div className="px-2 py-4 text-center text-sm text-muted-foreground">
                    No active campaigns — create one first.
                  </div>
                ) : bookableCampaigns.map(c => (
                  <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError msg={errors.campaignId} />
          </div>

          {/* Ad */}
          <div className="space-y-1.5">
            <Label htmlFor="bk-ad">Your ad <span className="text-red-500">*</span></Label>
            <CreativePicker id="bk-ad" campaignId={campaignId ? Number(campaignId) : undefined}
              value={creative} error={errors.creative}
              onChange={c => { setCreative(c); clearError("creative"); }} />
          </div>

          {/* Time slots */}
          <div className="space-y-1.5">
            <Label>Time slots <span className="text-red-500">*</span></Label>
            {slotsLoading ? (
              <p className="text-sm text-muted-foreground py-2">Loading slots…</p>
            ) : slots.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">No slots available for this space.</p>
            ) : (
              <div className="space-y-3">
                {screens.map(screen => {
                  const screenSlots = slots.filter(s => s.screen_id === screen.id);
                  if (screenSlots.length === 0) return null;
                  const days = [1, 2, 3, 4, 5, 6, 7].filter(d => screenSlots.some(s => s.day_of_week === d));
                  return (
                    <div key={screen.id} className="space-y-2">
                      {screens.length > 1 && (
                        <p className="text-xs font-semibold text-muted-foreground">{screen.label}</p>
                      )}
                      {days.map(day => (
                        <div key={day} className="space-y-2">
                          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{dayName(day)}</p>
                          {screenSlots
                            .filter(s => s.day_of_week === day)
                            .sort((a, b) => a.start_time.localeCompare(b.start_time))
                            .map(slot => {
                              const isChecked = slot.id in selectedSlots;
                              const pb = selectedSlots[slot.id] ?? "";
                              return (
                                <div key={slot.id}
                                  className={`rounded-xl border p-3 transition-colors ${isChecked ? "border-[#3a47c2] bg-[#fff8f0]" : "border-border"}`}>
                                  <div className="flex items-start gap-3">
                                    <Checkbox
                                      id={`slot-${slot.id}`}
                                      checked={isChecked}
                                      onCheckedChange={() => toggleSlot(slot.id)}
                                      className="mt-0.5 shrink-0 data-[state=checked]:bg-[#3a47c2] data-[state=checked]:border-[#3a47c2]"
                                    />
                                    <div className="flex-1 min-w-0">
                                      <label htmlFor={`slot-${slot.id}`} className="text-sm font-medium cursor-pointer">
                                        {slot.label}
                                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                                          {fmtTime(slot.start_time)}–{fmtTime(slot.end_time)} UTC
                                        </span>
                                      </label>
                                      <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                                        <span>{slot.est_impressions_per_playback} imp/play</span>
                                        <span>{slot.daily_capacity_playbacks.toLocaleString()} spots/day</span>
                                        <span>{fmtPrice(slot.total_price)}/day</span>
                                      </div>
                                      {isChecked && (
                                        <div className="mt-2 flex items-center gap-2">
                                          <label htmlFor={`pb-${slot.id}`} className="text-xs text-muted-foreground shrink-0">
                                            Plays per day
                                          </label>
                                          <Input
                                            id={`pb-${slot.id}`}
                                            type="number" min="1"
                                            max={maxPlays(slot)}
                                            value={pb}
                                            onChange={e => updateSlotPlaybacks(slot.id, e.target.value)}
                                            placeholder="e.g. 48"
                                            className="h-8 w-28 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                          />
                                          <span className="text-xs text-muted-foreground">max {maxPlays(slot)}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
            <FieldError msg={errors.slots} />
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="bk-start">Start date <span className="text-red-500">*</span></Label>
              <Input id="bk-start" type="date" value={startDate} min={minStartDate()}
                onChange={e => { setStartDate(e.target.value); clearError("startDate"); }}
                className={errors.startDate ? inputErrCn : inputCn} />
              {!errors.startDate && (
                <p className="text-xs text-muted-foreground">Must start at least 3 days from today.</p>
              )}
              <FieldError msg={errors.startDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bk-end">End date <span className="text-red-500">*</span></Label>
              <Input id="bk-end" type="date" value={endDate}
                onChange={e => { setEndDate(e.target.value); clearError("endDate"); }}
                className={errors.endDate ? inputErrCn : inputCn} />
              <FieldError msg={errors.endDate} />
            </div>
          </div>

          {/* Price, worked out by the server */}
          {readyToPrice && (simulation.isError ? (
            <p role="alert" className="whitespace-pre-line rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {simulation.error instanceof Error ? simulation.error.message : "We couldn't price this booking."}
            </p>
          ) : (
            <div className="rounded-lg bg-[#fff3e0] px-4 py-3 text-sm text-[#9a4f00]" aria-live="polite">
              {price == null ? "Working out the price…" : <>Total: <strong>{fmtMoney(price)}</strong></>}
              {price != null && (
                <span className="ml-2 text-xs opacity-75">
                  {creative ? "" : "for a 15-second ad · "}
                  {walletAvailable != null && `wallet has ${fmtMoney(floorCents(walletAvailable))}`}
                </span>
              )}
            </div>
          ))}

          {(walletShort || overBudget) && (
            <WalletShortfall key={price ?? "unknown"} needed={price} available={walletAvailable}
              note="The money is held when you send the request and only paid once the broadcaster approves." />
          )}

          <div className="flex justify-end gap-3 pt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting || !space}
              className="bg-[#3a47c2] text-white hover:bg-[#2f3a9e]">
              {isSubmitting ? "Sending…" : "Send booking request"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
