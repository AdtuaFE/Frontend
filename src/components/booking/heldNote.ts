// Why a booked time slot reads "Ads paused" on the owner's side. The backend marks a slot paused by the
// advertiser's campaign pause with auto_held; a slot the advertiser paused on its own has auto_held false.

type HeldInput = { slot_id: number; status: string; auto_held?: boolean | null };

/** Paused slots split by cause: by the campaign pause, or one at a time by the advertiser. */
export function pausedSlots(slots: HeldInput[]): { byCampaign: number[]; byAdvertiser: number[] } {
  const held = slots.filter(s => s.status === "held");
  return {
    byCampaign: held.filter(s => s.auto_held === true).map(s => s.slot_id),
    byAdvertiser: held.filter(s => s.auto_held !== true).map(s => s.slot_id),
  };
}
