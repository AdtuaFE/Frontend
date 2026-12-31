// A pending request can lose its only active ad (either side can archive it before approval).
// The backend then refuses the approval that would accept the booking, so the page says why
// instead of offering an Approve that fails. Same rule as the backend's approval guard.

type AssetLike = { status: string };
type SlotLike = { slot_id: number; status: string };

/** Slots that left the booking after a rejection; they don't count toward "every slot approved". */
const SEVERED = new Set(["dropped", "rescheduled", "cancelled"]);
/** Slots that passed review: approved, or approved while the campaign was paused. */
const COMMITTED = new Set(["approved", "held"]);

/** The booking has ads, but none is active (an empty list isn't blocked). */
export const missingActiveAd = (assets: AssetLike[]) =>
  assets.length > 0 && !assets.some(a => a.status === "active");

/** Would approving these slots accept the booking? That's the approval the backend refuses without an ad. */
export const approvalCompletesBooking = (slots: SlotLike[], slotIds: number[]) =>
  slots.filter(s => !slotIds.includes(s.slot_id) && !SEVERED.has(s.status)).every(s => COMMITTED.has(s.status));
