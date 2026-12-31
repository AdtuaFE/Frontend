import { isWholeCents } from "@/lib/money";
export type ScreenSlot = {
  id: number;
  screen_id: number;
  slot_group_id?: string | null;
  day_of_week: number; // 1 = Monday .. 7 = Sunday
  label: string;
  start_time: string;
  end_time: string;
  est_impressions_per_playback: number;
  daily_capacity_playbacks: number;
  total_price: number;
};

export type SlotFieldVariance = {
  times: boolean;
  label: boolean;
  impressions: boolean;
  capacity: boolean;
  price: boolean;
};

export type SlotCard = {
  key: string;
  groupId: string | null;
  slots: ScreenSlot[];
  hasDivergence: boolean;
  varies: SlotFieldVariance;
};

export type SlotEditForm = {
  start_time: string;
  end_time: string;
  est_impressions_per_playback: string;
  daily_capacity_playbacks: string;
  total_price: string;
};

export const SHORT_DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const toTimeInput = (t: string) => (t.startsWith("24:00") ? "00:00" : t.slice(0, 5));
export const toApiStartTime = (t: string) => `${t}:00`;
export const toApiEndTime = (t: string) => (t === "00:00" ? "24:00:00" : `${t}:00`);

export function toSlotEditForm(slot: ScreenSlot): SlotEditForm {
  return {
    start_time: toTimeInput(slot.start_time),
    end_time: toTimeInput(slot.end_time),
    est_impressions_per_playback: String(slot.est_impressions_per_playback),
    daily_capacity_playbacks: String(slot.daily_capacity_playbacks),
    total_price: String(slot.total_price),
  };
}

const isValidTime = (v: string) => /^\d{2}:\d{2}$/.test(v);

// Intentional > 0 UI floor (matches min="1" inputs and PR #39 review), even though backend accepts 0 impressions.
const isPositiveNumber = (v: string) => {
  const trimmed = v.trim();
  if (trimmed === "") return false;
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0;
};

/** Pre-fills uniform group fields and leaves per-day varied fields blank so edits don't compare against day 1. */
export function toGroupEditForm(card: SlotCard): SlotEditForm {
  const base = toSlotEditForm(card.slots[0]);
  return {
    start_time: card.varies.times ? "" : base.start_time,
    end_time: card.varies.times ? "" : base.end_time,
    est_impressions_per_playback: card.varies.impressions ? "" : base.est_impressions_per_playback,
    daily_capacity_playbacks: card.varies.capacity ? "" : base.daily_capacity_playbacks,
    total_price: card.varies.price ? "" : base.total_price,
  };
}

/** The price is a real number but goes past cents, which the backend refuses. */
export const slotPriceTooPrecise = (form: SlotEditForm) => isPositiveNumber(form.total_price) && !isWholeCents(form.total_price);

export function isSlotEditFormComplete(form: SlotEditForm, varies?: SlotFieldVariance): boolean {
  // Varied times must be left completely blank or filled as a pair so a partial change can't invert another day.
  const timesOk =
    varies?.times && form.start_time === "" && form.end_time === ""
      ? true
      : isValidTime(form.start_time) && isValidTime(form.end_time);

  const numericOk = (val: string, allowBlank: boolean | undefined) =>
    (Boolean(allowBlank) && val.trim() === "") || isPositiveNumber(val);

  return (
    timesOk &&
    numericOk(form.est_impressions_per_playback, varies?.impressions) &&
    numericOk(form.daily_capacity_playbacks, varies?.capacity) &&
    numericOk(form.total_price, varies?.price) &&
    !slotPriceTooPrecise(form)
  );
}

/** Sends only changed fields so batch "Edit all" doesn't clobber diverged days. */
export function buildSlotPatchPayload(
  form: SlotEditForm,
  initial: SlotEditForm,
): Record<string, string | number> {
  const patch: Record<string, string | number> = {};
  if (form.start_time !== "" && form.start_time !== initial.start_time) {
    patch.start_time = toApiStartTime(form.start_time);
  }
  if (form.end_time !== "" && form.end_time !== initial.end_time) {
    patch.end_time = toApiEndTime(form.end_time);
  }
  if (
    form.est_impressions_per_playback.trim() !== "" &&
    form.est_impressions_per_playback.trim() !== initial.est_impressions_per_playback.trim()
  ) {
    patch.est_impressions_per_playback = Number(form.est_impressions_per_playback);
  }
  if (
    form.daily_capacity_playbacks.trim() !== "" &&
    form.daily_capacity_playbacks.trim() !== initial.daily_capacity_playbacks.trim()
  ) {
    patch.daily_capacity_playbacks = Number(form.daily_capacity_playbacks);
  }
  if (
    form.total_price.trim() !== "" &&
    form.total_price.trim() !== initial.total_price.trim()
  ) {
    patch.total_price = Number(form.total_price);
  }
  return patch;
}

/**
 * One card per time slot. Days created together share a slot_group_id; older slots have none, so
 * those are matched by label and hours. Only a card with a groupId can be edited in one step.
 */
export function groupSlotsByCard(screenSlots: ScreenSlot[]): SlotCard[] {
  const map = new Map<string, ScreenSlot[]>();
  for (const s of screenSlots) {
    const key = s.slot_group_id ?? `same-${s.label}|${s.start_time}|${s.end_time}`;
    const list = map.get(key) ?? [];
    list.push(s);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .map(([key, group]) => {
      const sorted = [...group].sort((a, b) => a.day_of_week - b.day_of_week);
      const first = sorted[0];
      const varies: SlotFieldVariance = {
        times: sorted.some(s => s.start_time !== first.start_time || s.end_time !== first.end_time),
        label: sorted.some(s => s.label !== first.label),
        impressions: sorted.some(s => s.est_impressions_per_playback !== first.est_impressions_per_playback),
        capacity: sorted.some(s => s.daily_capacity_playbacks !== first.daily_capacity_playbacks),
        price: sorted.some(s => s.total_price !== first.total_price),
      };
      return {
        key,
        groupId: first.slot_group_id ?? null,
        slots: sorted,
        hasDivergence: Object.values(varies).some(Boolean),
        varies,
      };
    })
    .sort(
      (a, b) =>
        a.slots[0].day_of_week - b.slots[0].day_of_week ||
        a.slots[0].start_time.localeCompare(b.slots[0].start_time),
    );
}
