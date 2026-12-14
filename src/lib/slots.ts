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

export type SlotCard = {
  key: string;
  groupId: string | null;
  slots: ScreenSlot[];
  hasDivergence: boolean;
  timesVary: boolean;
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

export function isSlotEditFormComplete(form: SlotEditForm): boolean {
  return (
    /^\d{2}:\d{2}$/.test(form.start_time) &&
    /^\d{2}:\d{2}$/.test(form.end_time) &&
    form.est_impressions_per_playback.trim() !== "" &&
    form.daily_capacity_playbacks.trim() !== "" &&
    form.total_price.trim() !== ""
  );
}

/** Sends only changed fields so batch "Edit all" doesn't clobber diverged days. */
export function buildSlotPatchPayload(
  form: SlotEditForm,
  initial: SlotEditForm,
): Record<string, string | number> {
  const patch: Record<string, string | number> = {};
  if (form.start_time !== initial.start_time) {
    patch.start_time = toApiStartTime(form.start_time);
  }
  if (form.end_time !== initial.end_time) {
    patch.end_time = toApiEndTime(form.end_time);
  }
  if (form.est_impressions_per_playback.trim() !== initial.est_impressions_per_playback.trim()) {
    patch.est_impressions_per_playback = Number(form.est_impressions_per_playback);
  }
  if (form.daily_capacity_playbacks.trim() !== initial.daily_capacity_playbacks.trim()) {
    patch.daily_capacity_playbacks = Number(form.daily_capacity_playbacks);
  }
  if (form.total_price.trim() !== initial.total_price.trim()) {
    patch.total_price = Number(form.total_price);
  }
  return patch;
}

export function groupSlotsByCard(screenSlots: ScreenSlot[]): SlotCard[] {
  const map = new Map<string, ScreenSlot[]>();
  for (const s of screenSlots) {
    const key = s.slot_group_id ?? `single-${s.id}`;
    const list = map.get(key) ?? [];
    list.push(s);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .map(([key, group]) => {
      const sorted = [...group].sort((a, b) => a.day_of_week - b.day_of_week);
      const first = sorted[0];
      const timesVary = sorted.some(
        s => s.start_time !== first.start_time || s.end_time !== first.end_time,
      );
      const hasDivergence =
        timesVary ||
        sorted.some(
          s =>
            s.label !== first.label ||
            s.est_impressions_per_playback !== first.est_impressions_per_playback ||
            s.daily_capacity_playbacks !== first.daily_capacity_playbacks ||
            s.total_price !== first.total_price,
        );
      return {
        key,
        groupId: first.slot_group_id ?? null,
        slots: sorted,
        hasDivergence,
        timesVary,
      };
    })
    .sort(
      (a, b) =>
        a.slots[0].day_of_week - b.slots[0].day_of_week ||
        a.slots[0].start_time.localeCompare(b.slots[0].start_time),
    );
}
