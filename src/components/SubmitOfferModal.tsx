import { FormEvent, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { fmtPrice } from "@/components/browse/browseData";
import { groupSchedule, groupSlots, type SlotGroup } from "@/components/booking/bookingFlow";
import { SHORT_DAYS } from "@/lib/slots";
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
  total_price: number;
};

type MySpace = {
  id: number;
  name: string;
  space_type: string;
  city: string | null;
  region: string | null;
  cpm: number | null;
  is_active: boolean;
};

type SlotEntry = { slotId: string; playbacks: string };

type SpaceSelection = {
  slots: SlotEntry[];
  price: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: number;
  campaignBudget?: number | null;
  onSuccess?: () => void;
};

export function SubmitOfferModal({ open, onOpenChange, campaignId, campaignBudget, onSuccess }: Props) {
  const [selected, setSelected] = useState<Record<number, SpaceSelection>>({});
  const [slotsMap, setSlotsMap] = useState<Record<number, Slot[]>>({});
  const [screensMap, setScreensMap] = useState<Record<number, Screen[]>>({});
  const [loadingSlots, setLoadingSlots] = useState<Record<number, boolean>>({});
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: spaces = [] } = useQuery<MySpace[]>({
    queryKey: ["spaces-mine"],
    queryFn: () => api.get<MySpace[]>("/api/spaces/mine"),
    enabled: open,
  });

  const activeSpaces = spaces.filter(s => s.is_active);

  const totalProposed = Object.values(selected).reduce((sum, v) => sum + (Number(v.price) || 0), 0);
  const selectedCount = Object.keys(selected).length;
  const overBudget = campaignBudget != null && totalProposed > campaignBudget;

  const fetchSlots = async (spaceId: number) => {
    if (slotsMap[spaceId] !== undefined || loadingSlots[spaceId]) return;
    setLoadingSlots(prev => ({ ...prev, [spaceId]: true }));
    try {
      const screens = await api.get<Screen[]>(`/api/spaces/${spaceId}/screens`);
      const slotArrays = await Promise.all(
        screens.map(s => api.get<Slot[]>(`/api/spaces/${spaceId}/screens/${s.id}/slots`))
      );
      const slots = slotArrays.flat();
      setScreensMap(prev => ({ ...prev, [spaceId]: screens }));
      setSlotsMap(prev => ({ ...prev, [spaceId]: slots }));
      // With only one time slot to offer, tick it straight away.
      if (screens.flatMap((_, i) => groupSlots(slotArrays[i])).length === 1) {
        setSelected(prev => {
          if (prev[spaceId] === undefined) return prev;
          const existing = prev[spaceId];
          if (existing.slots.length === 0) {
            return { ...prev, [spaceId]: { ...existing, slots: slots.map(sl => ({ slotId: String(sl.id), playbacks: "" })) } };
          }
          return prev;
        });
      }
    } catch {
      setSlotsMap(prev => ({ ...prev, [spaceId]: [] }));
    } finally {
      setLoadingSlots(prev => ({ ...prev, [spaceId]: false }));
    }
  };

  const handleToggle = (spaceId: number, cpm: number | null) => {
    setSelected(prev => {
      if (prev[spaceId] !== undefined) {
        const { [spaceId]: _, ...rest } = prev;
        return rest;
      }
      fetchSlots(spaceId);
      return { ...prev, [spaceId]: { slots: [], price: cpm != null ? String(cpm) : "" } };
    });
  };

  const setSlots = (spaceId: number, change: (slots: SlotEntry[]) => SlotEntry[]) => {
    setSelected(prev => prev[spaceId] ? { ...prev, [spaceId]: { ...prev[spaceId], slots: change(prev[spaceId].slots) } } : prev);
  };
  const idsOf = (g: SlotGroup) => g.slots.map(sl => String(sl.id));

  /** Ticks or unticks a whole time slot, every day of it. */
  const toggleGroup = (spaceId: number, g: SlotGroup) => {
    const ids = idsOf(g);
    setSlots(spaceId, prev => {
      const rest = prev.filter(sl => !ids.includes(sl.slotId));
      return rest.length < prev.length ? rest : [...prev, ...ids.map(slotId => ({ slotId, playbacks: "" }))];
    });
  };

  /** Adds or removes one day of a ticked time slot; an added day takes the same plays a day. */
  const toggleDay = (spaceId: number, g: SlotGroup, slotId: string) => {
    const ids = idsOf(g);
    setSlots(spaceId, prev => prev.some(sl => sl.slotId === slotId)
      ? prev.filter(sl => sl.slotId !== slotId)
      : [...prev, { slotId, playbacks: prev.find(sl => ids.includes(sl.slotId))?.playbacks ?? "" }]);
  };

  const updateGroupPlaybacks = (spaceId: number, g: SlotGroup, value: string) => {
    const ids = idsOf(g);
    setSlots(spaceId, prev => prev.map(sl => ids.includes(sl.slotId) ? { ...sl, playbacks: value } : sl));
  };

  const updatePrice = (spaceId: number, value: string) => {
    setSelected(prev => ({ ...prev, [spaceId]: { ...prev[spaceId], price: value } }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const entries = Object.entries(selected);
    if (entries.length === 0) { toast.error("Select at least one space"); return; }

    const invalid = entries.some(([, s]) =>
      s.slots.length === 0 ||
      s.slots.some(sl => !sl.slotId || !sl.playbacks || Number(sl.playbacks) < 1) ||
      !s.price || isNaN(Number(s.price)) || Number(s.price) <= 0
    );
    if (invalid) {
      toast.error("Select slots, fill daily playbacks, and set a price for each space");
      return;
    }

    setIsSubmitting(true);
    try {
      await api.post(`/api/campaigns/${campaignId}/offers`, {
        spaces: entries.map(([id, s]) => ({
          space_id: Number(id),
          proposed_price: Number(s.price),
          slots: s.slots.map(sl => ({
            slot_id: Number(sl.slotId),
            daily_playbacks_allocated: Number(sl.playbacks),
          })),
        })),
        message: message.trim() || undefined,
      });
      toast.success("Offer submitted");
      handleClose();
      onSuccess?.();
    } catch (err) {
      // The server names slots by number; say which time slot and day, so the owner knows what to untick.
      const all = Object.values(slotsMap).flat();
      toast.error(err instanceof Error
        ? err.message.replace(/\bSlot (\d+)\b/g, (text, slotId) => {
          const sl = all.find(x => x.id === Number(slotId));
          return sl ? `${sl.label} on ${SHORT_DAYS[sl.day_of_week]}` : text;
        })
        : "Submit failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setSelected({});
    setMessage("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={open => { if (!open) handleClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Submit an offer</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-1">
          {campaignBudget != null && (
            <div className="rounded-lg bg-[#fff3e0] px-4 py-3 text-sm text-[#9a4f00]">
              Campaign budget: <strong>${campaignBudget.toLocaleString()}</strong>
            </div>
          )}

          <div className="space-y-2">
            <Label>Select your spaces</Label>
            {activeSpaces.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">
                You have no active spaces. Add and activate a space first.
              </p>
            ) : (
              <div className="space-y-2">
                {activeSpaces.map(s => {
                  const isSelected = selected[s.id] !== undefined;
                  const sel = selected[s.id];
                  const spaceSlots = slotsMap[s.id] ?? [];
                  const isLoadingSpaceSlots = loadingSlots[s.id] ?? false;

                  return (
                    <div key={s.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        isSelected ? "border-[#3a47c2] bg-[#fff8f0]" : "border-border"
                      }`}>
                      {/* Space header */}
                      <div className="flex items-center gap-3">
                        <Checkbox
                          id={`os-${s.id}`}
                          checked={isSelected}
                          onCheckedChange={() => handleToggle(s.id, s.cpm)}
                          className="data-[state=checked]:bg-[#3a47c2] data-[state=checked]:border-[#3a47c2] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <label htmlFor={`os-${s.id}`}
                            className="text-sm font-medium cursor-pointer block truncate">
                            {s.name}
                          </label>
                          <p className="text-xs text-muted-foreground capitalize">
                            {s.space_type.replace(/_/g, " ")}
                            {s.city ? ` · ${[s.city, s.region].filter(Boolean).join(', ')}` : ""}
                            {s.cpm != null ? ` · $${s.cpm} CPM` : ""}
                          </p>
                        </div>
                      </div>

                      {/* Expanded when selected */}
                      {isSelected && sel && (
                        <div className="mt-3 pt-3 border-t border-[#ffe5cc] space-y-3">
                          {/* Slot checkboxes */}
                          <div className="space-y-1.5">
                            <p className="text-xs font-medium text-muted-foreground">Time slots</p>
                            {isLoadingSpaceSlots ? (
                              <p className="text-xs text-muted-foreground py-1">Loading…</p>
                            ) : spaceSlots.length === 0 ? (
                              <p className="text-xs text-muted-foreground py-1">No slots found</p>
                            ) : (
                              <div className="space-y-3">
                                {(screensMap[s.id] ?? []).map(screen => {
                                  const screenSlots = spaceSlots.filter(sl => sl.screen_id === screen.id);
                                  if (screenSlots.length === 0) return null;
                                  const multiScreen = (screensMap[s.id] ?? []).length > 1;
                                  return (
                                    <div key={screen.id} className="space-y-2">
                                      {multiScreen && (
                                        <p className="text-xs font-semibold text-muted-foreground">{screen.label}</p>
                                      )}
                                      {groupSlots(screenSlots).map(g => {
                                        const ids = idsOf(g);
                                        const picked = sel.slots.filter(sl => ids.includes(sl.slotId));
                                        const checked = picked.length > 0;
                                        const pickedIds = new Set(picked.map(sl => sl.slotId));
                                        // One number for every picked day, so the smallest day sets the limit.
                                        const max = Math.min(...g.slots
                                          .filter(sl => !checked || pickedIds.has(String(sl.id)))
                                          .map(sl => sl.daily_capacity_playbacks));
                                        const boxId = `slot-${s.id}-${g.slots[0].id}`;
                                        return (
                                          <div key={g.key}
                                            className={`rounded-lg border px-2.5 py-2 transition-colors ${checked ? "border-[#3a47c2] bg-white" : "border-border"}`}>
                                            <div className="flex items-start gap-2">
                                              <Checkbox
                                                id={boxId}
                                                checked={checked}
                                                onCheckedChange={() => toggleGroup(s.id, g)}
                                                className="mt-0.5 shrink-0 data-[state=checked]:bg-[#3a47c2] data-[state=checked]:border-[#3a47c2]"
                                              />
                                              <div className="flex-1 min-w-0">
                                                <label htmlFor={boxId} className="block text-xs font-medium cursor-pointer">
                                                  {g.label}
                                                  <span className="block font-normal text-muted-foreground">{groupSchedule(g)}</span>
                                                </label>
                                                {checked && (
                                                  <div className="mt-2 space-y-2">
                                                    {g.slots.length > 1 && (
                                                      <div role="group" aria-label={`Days for ${g.label}`} className="flex flex-wrap gap-1">
                                                        {[...g.slots].sort((a, b) => a.day_of_week - b.day_of_week).map(sl => {
                                                          const on = pickedIds.has(String(sl.id));
                                                          return (
                                                            <button key={sl.id} type="button" aria-pressed={on}
                                                              onClick={() => toggleDay(s.id, g, String(sl.id))}
                                                              className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                                                                on ? "border-[#3a47c2] bg-[#f2f5ff] text-[#3a47c2]" : "border-border text-muted-foreground hover:border-[#3a47c2]"}`}>
                                                              {SHORT_DAYS[sl.day_of_week]}
                                                            </button>
                                                          );
                                                        })}
                                                      </div>
                                                    )}
                                                    <div className="flex items-center gap-2">
                                                      <label htmlFor={`${boxId}-plays`} className="text-xs text-muted-foreground shrink-0">Max daily plays</label>
                                                      <Input
                                                        id={`${boxId}-plays`}
                                                        type="number" min="1" max={max}
                                                        value={picked[0].playbacks}
                                                        onChange={e => updateGroupPlaybacks(s.id, g, e.target.value)}
                                                        placeholder="e.g. 48"
                                                        className="h-7 w-24 text-xs rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                                      />
                                                      <span className="text-xs text-muted-foreground">max {max}</span>
                                                    </div>
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Proposed price */}
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground shrink-0">Proposed price ($)</span>
                            <Input
                              type="number" min="0" step="0.01"
                              value={sel.price}
                              onChange={e => updatePrice(s.id, e.target.value)}
                              placeholder="Price"
                              className="h-8 w-32 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedCount > 0 && (
            <div className="flex items-center justify-between text-sm border-t pt-3">
              <span className="text-muted-foreground">
                {selectedCount} space{selectedCount > 1 ? "s" : ""} · Total proposed
              </span>
              <span className={overBudget ? "text-red-600 font-medium" : "font-medium"}>
                {fmtPrice(totalProposed)}
                {overBudget && <span className="ml-1.5 text-xs">exceeds budget</span>}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="offer-msg">Message (optional)</Label>
            <Textarea
              id="offer-msg"
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Tell the advertiser why your space is a great fit…"
              className="min-h-[80px] rounded-lg border-[#d7dce3] px-3 py-2 text-sm focus-visible:ring-[#3a47c2]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-1">
            <Button type="button" variant="outline" onClick={handleClose}>Cancel</Button>
            <Button
              type="submit"
              disabled={isSubmitting || selectedCount === 0}
              className="bg-[#3a47c2] text-white hover:bg-[#2f3a9e]">
              {isSubmitting ? "Submitting…" : "Submit offer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
