import { WHOLE_CENTS_ERROR, isWholeCents } from "@/lib/money";
import { SPACE_TYPE, inchesLabel, isDisplayType, isVenueType, parseInches } from "@/lib/spaceTypes";

/**
 * Draft model for the Add Space flow.
 *
 * On publish the space is created from `toCreateSpacePayload`, then its screens and their
 * multi-day slot batches from `toScreenRequests`. The API keeps one display type, resolution and
 * size per space, so they're asked once, on the first screen. Blocked dates have no endpoint yet,
 * so they stay in the draft only.
 */

export const DAYS = [
  { key: "mon", label: "Mon" },
  { key: "tue", label: "Tue" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "Thu" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "Sat" },
  { key: "sun", label: "Sun" },
] as const;

export type DayKey = (typeof DAYS)[number]["key"];

/** Every advertiser play is a fixed 15-second unit — see FEATURES.md "The Playback Unit". */
export const PLAY_SECONDS = 15;

export type TimeSlot = {
  id: string;
  name: string;
  days: DayKey[];
  /** "HH:MM" in 24h local time. */
  startTime: string;
  endTime: string;
  /** What the broadcaster charges for the whole window, per day. */
  pricePerDay: string;
};

export type ScreenDraft = {
  id: string;
  name: string;
  displayType: string;
  widthPx: string;
  heightPx: string;
  /** Diagonal, in inches. */
  sizeInches: string;
  /** When set, this screen mirrors the referenced screen's slots instead of its own. */
  sameScheduleAs: string | null;
  slots: TimeSlot[];
  /** ISO yyyy-mm-dd dates the screen is unavailable. */
  blockedDates: string[];
};

export type PhotoDraft = {
  id: string;
  /** Object URL for preview. Files are uploaded after the space is created. */
  previewUrl: string;
  name: string;
  isPrimary: boolean;
};

export type SpaceDraft = {
  name: string;
  description: string;
  venueType: string;
  audience: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  region: string;
  country: string;
  postalCode: string;
  geoLat: number | null;
  geoLng: number | null;
  screens: ScreenDraft[];
};

export const STEPS = [
  { key: "basics", label: "Basics" },
  { key: "location", label: "Location" },
  { key: "screens", label: "Screens" },
  { key: "schedule", label: "Pricing & Schedule" },
  { key: "review", label: "Review & Submit" },
] as const;

export type StepKey = (typeof STEPS)[number]["key"];

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function emptySlot(index: number): TimeSlot {
  return {
    id: newId(),
    name: `Time Slot ${index + 1}`,
    days: ["mon", "tue", "wed", "thu"],
    startTime: "11:00",
    endTime: "14:00",
    pricePerDay: "",
  };
}

export function emptyScreen(): ScreenDraft {
  return {
    id: newId(),
    name: "",
    displayType: "",
    widthPx: "",
    heightPx: "",
    sizeInches: "",
    sameScheduleAs: null,
    slots: [emptySlot(0)],
    blockedDates: [],
  };
}

export function emptyDraft(): SpaceDraft {
  return {
    name: "",
    description: "",
    venueType: "",
    audience: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    region: "",
    country: "US",
    postalCode: "",
    geoLat: null,
    geoLng: null,
    screens: [emptyScreen()],
  };
}

/* ---------- derived values ---------- */

/** "Mon–Thu" when the days run consecutively, otherwise "Sat, Sun". */
export function formatDays(days: DayKey[]): string {
  const order = DAYS.map(d => d.key);
  const sorted = [...days].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (!sorted.length) return "No days";
  const labelOf = (k: DayKey) => DAYS.find(d => d.key === k)!.label;
  const indices = sorted.map(k => order.indexOf(k));
  const consecutive = indices.every((v, i) => i === 0 || v === indices[i - 1] + 1);
  if (consecutive && sorted.length > 2) return `${labelOf(sorted[0])}–${labelOf(sorted[sorted.length - 1])}`;
  return sorted.map(labelOf).join(", ");
}

/** Minutes covered by a slot, handling windows that wrap past midnight. */
export function slotMinutes(slot: TimeSlot): number {
  const [sh, sm] = slot.startTime.split(":").map(Number);
  const [eh, em] = slot.endTime.split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  return end > start ? end - start : 24 * 60 - start + end;
}

/** Same limits the API enforces on a screen's label. */
export const SCREEN_NAME_MIN = 2;
export const SCREEN_NAME_MAX = 50;

/**
 * Why a screen name would be rejected, or null if it's fine. `taken` is every other name
 * already used in the same space; names are compared ignoring case and surrounding spaces.
 */
export function screenNameError(name: string, taken: string[] = []): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Screen name is required";
  if (trimmed.length < SCREEN_NAME_MIN) return `Use at least ${SCREEN_NAME_MIN} characters`;
  if (trimmed.length > SCREEN_NAME_MAX) return `Keep it to ${SCREEN_NAME_MAX} characters or fewer`;
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return "Include at least one letter or number";
  const key = trimmed.toLowerCase();
  if (taken.some(t => t.trim().toLowerCase() === key)) return "This space already has a screen with this name";
  return null;
}

/** A slot's name, or its position when left blank — as the form shows it. */
export function slotLabel(slot: TimeSlot, index: number): string {
  return slot.name.trim() || `Time Slot ${index + 1}`;
}

/** The API takes at most this many slots per screen on one day. */
export const MAX_SLOTS_PER_DAY = 3;

/** "HH:MM" as minutes since midnight; NaN when unset. */
function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Slots can't run past midnight, so an end of 00:00 means midnight at the end of the day. */
function endMinutes(slot: TimeSlot): number {
  const end = toMinutes(slot.endTime);
  return end === 0 ? 24 * 60 : end;
}

/**
 * What the API would reject in one screen's slots, keyed `slot.<id>` for the price and
 * `slot.<id>.time` for the times. The API only checks a new slot against the ones already
 * saved, and publish sends a screen's slots together, so they're checked against each other
 * here. A slot with no days creates nothing on publish, so it's skipped.
 */
export function slotErrors(slots: TimeSlot[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const live = slots.filter(s => s.days.length > 0);
  live.forEach((slot, i) => {
    const price = Number(slot.pricePerDay);
    if (!slot.pricePerDay.trim() || !Number.isFinite(price) || price <= 0) {
      errors[`slot.${slot.id}`] = "Set a price above $0";
    } else if (!isWholeCents(slot.pricePerDay)) {
      errors[`slot.${slot.id}`] = WHOLE_CENTS_ERROR;
    }

    const start = toMinutes(slot.startTime);
    const end = endMinutes(slot);
    const earlier = live.slice(0, i);
    const sharedDay = (other: TimeSlot) => DAYS.find(d => slot.days.includes(d.key) && other.days.includes(d.key));
    const clash = earlier.find(o => sharedDay(o) && start < endMinutes(o) && toMinutes(o.startTime) < end);
    const fullDay = DAYS.find(
      d => slot.days.includes(d.key) && earlier.filter(o => o.days.includes(d.key)).length >= MAX_SLOTS_PER_DAY,
    );

    let timeError = "";
    if (Number.isNaN(start) || Number.isNaN(end)) timeError = "Set a start and end time";
    else if (start % 30 || end % 30) timeError = "Times must be on the hour or half hour";
    else if (end <= start) timeError = "End time must be after the start time";
    else if (clash) timeError = `Overlaps ${slotLabel(clash, slots.indexOf(clash))} on ${sharedDay(clash)!.label}`;
    else if (fullDay) timeError = `${fullDay.label} already has ${MAX_SLOTS_PER_DAY} time slots`;
    if (timeError) errors[`slot.${slot.id}.time`] = timeError;
  });
  return errors;
}

export function slotPlays(slot: TimeSlot): number {
  return Math.floor((slotMinutes(slot) * 60) / PLAY_SECONDS);
}

export function slotPricePerPlay(slot: TimeSlot): number {
  const plays = slotPlays(slot);
  const price = Number(slot.pricePerDay);
  if (!plays || !Number.isFinite(price) || price <= 0) return 0;
  return price / plays;
}

/** The slots a screen actually runs — its own, or those of the screen it mirrors. */
export function effectiveSlots(screen: ScreenDraft, all: ScreenDraft[]): TimeSlot[] {
  if (!screen.sameScheduleAs) return screen.slots;
  const source = all.find(s => s.id === screen.sameScheduleAs);
  return source ? source.slots : screen.slots;
}

/** Monthly ceiling if every listed slot sells out, across all screens. */
export function monthlyEarningsCeiling(screens: ScreenDraft[]): number {
  const weeksPerMonth = 52 / 12;
  return screens.reduce((total, screen) => {
    const slots = effectiveSlots(screen, screens);
    const perWeek = slots.reduce((sum, slot) => {
      const price = Number(slot.pricePerDay);
      if (!Number.isFinite(price) || price <= 0) return sum;
      return sum + price * slot.days.length;
    }, 0);
    return total + perWeek * weeksPerMonth;
  }, 0);
}

/**
 * CPM the API needs, derived from the draft's per-day pricing.
 *
 * The backend prices playbacks as `(cpm / 1000) × est_impressions_per_playback`
 * (FEATURES.md "Slot-Based Bookings"). The flow collects a price per 15-second play
 * instead, so this inverts that formula against the default impression estimate to land
 * on an equivalent CPM. Replace this once the API accepts per-day slot prices directly.
 */
export const DEFAULT_IMPRESSIONS_PER_PLAY = 10;

export function derivedCpm(screens: ScreenDraft[]): number {
  const perPlay: number[] = [];
  for (const screen of screens) {
    for (const slot of effectiveSlots(screen, screens)) {
      const p = slotPricePerPlay(slot);
      if (p > 0) perPlay.push(p);
    }
  }
  if (!perPlay.length) return 0;
  const avg = perPlay.reduce((a, b) => a + b, 0) / perPlay.length;
  return Number(((avg / DEFAULT_IMPRESSIONS_PER_PLAY) * 1000).toFixed(2));
}

export function estDailyImpressions(screens: ScreenDraft[]): number {
  let weekly = 0;
  for (const screen of screens) {
    for (const slot of effectiveSlots(screen, screens)) {
      weekly += slotPlays(slot) * slot.days.length * DEFAULT_IMPRESSIONS_PER_PLAY;
    }
  }
  return Math.round(weekly / 7);
}

/** Narrows the draft to the fields POST /api/spaces accepts today. */
export function toCreateSpacePayload(draft: SpaceDraft) {
  const primary = draft.screens[0];
  const interests = draft.audience.split(",").map(s => s.trim()).filter(Boolean);
  return {
    name: draft.name,
    description: draft.description || undefined,
    space_type: SPACE_TYPE,
    display_type: primary?.displayType,
    city: draft.city,
    country: draft.country,
    cpm: derivedCpm(draft.screens),
    width_px: primary?.widthPx ? Number(primary.widthPx) : undefined,
    height_px: primary?.heightPx ? Number(primary.heightPx) : undefined,
    size_label: primary ? inchesLabel(primary.sizeInches) : undefined,
    est_daily_impressions: estDailyImpressions(draft.screens) || undefined,
    interests: interests.length ? interests : undefined,
    venue_type: draft.venueType,
    address_line1: draft.addressLine1 || undefined,
    address_line2: draft.addressLine2 || undefined,
    region: draft.region || undefined,
    postal_code: draft.postalCode || undefined,
  };
}

export type SlotRequest = {
  days_of_week: number[];
  label: string;
  start_time: string;
  end_time: string;
  est_impressions_per_playback: number;
  daily_capacity_playbacks: number;
  total_price: number;
};

export type ScreenRequest = { label: string; slots: SlotRequest[] };

/**
 * Screens and slots for POST /api/spaces/:id/screens and .../screens/:screenId/slots/batch.
 * Each draft slot with selected days becomes one atomic multi-day batch request (1 = Monday … 7 = Sunday).
 */
export function toScreenRequests(draft: SpaceDraft): ScreenRequest[] {
  return draft.screens.map((screen, i) => ({
    label: screen.name.trim() || `Screen ${i + 1}`,
    slots: effectiveSlots(screen, draft.screens).flatMap((slot, slotIndex) =>
      slot.days.length === 0
        ? []
        : [
            {
              days_of_week: slot.days.map(day => DAYS.findIndex(d => d.key === day) + 1),
              label: slotLabel(slot, slotIndex),
              start_time: `${slot.startTime}:00`,
              // The API writes the end of the day as 24:00, which a time input can't show.
              end_time: slot.endTime === "00:00" ? "24:00:00" : `${slot.endTime}:00`,
              est_impressions_per_playback: DEFAULT_IMPRESSIONS_PER_PLAY,
              daily_capacity_playbacks: slotPlays(slot),
              total_price: Number(slot.pricePerDay),
            },
          ],
    ),
  }));
}

/* ---------- refusals ---------- */

/**
 * Where to send the owner when the API refuses the space itself: the step and field it's about,
 * in plain words. Null when the message isn't about a field in the flow.
 */
export function refusalTarget(
  message: string, draft: SpaceDraft,
): { step: StepKey; errors: Record<string, string> } | null {
  const screen = draft.screens[0]?.id;
  const fields: [RegExp, StepKey, string, string][] = [
    [/^name\b/m, "basics", "name", "Space name is required"],
    [/^venue_type\b/m, "basics", "venueType", "Pick a venue type"],
    [/^city\b/m, "location", "city", "City is required"],
    [/^country\b/m, "location", "country", "Pick a country"],
    [/^display_type\b/m, "screens", `screen.${screen}.displayType`, "Pick a display type"],
  ];
  const hits = fields.filter(([pattern]) => pattern.test(message));
  if (!hits.length) return null;
  const step = hits[0][1];
  return { step, errors: Object.fromEntries(hits.filter(h => h[1] === step).map(h => [h[2], h[3]])) };
}

/** The draft value a field's error key points at. */
export function fieldValue(draft: SpaceDraft, key: string): unknown {
  const [scope, id, field] = key.split(".");
  if (scope === "screen") return draft.screens.find(s => s.id === id)?.[field as keyof ScreenDraft];
  return draft[key as keyof SpaceDraft];
}

/**
 * The messages still worth showing after an edit: those that still apply, with their current
 * wording, plus any the API gave for a field that hasn't been touched since. Never adds new ones.
 */
export function remainingErrors(
  shown: Record<string, string>,
  now: Record<string, string>,
  untouched: (key: string) => boolean = () => false,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(shown)
      .filter(([key]) => key in now || untouched(key))
      .map(([key, message]) => [key, now[key] ?? message]),
  );
}

/* ---------- draft persistence ---------- */

const DRAFT_KEY = "adtua_space_draft";

export function saveDraft(draft: SpaceDraft, step: StepKey): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, step }));
  } catch {
    /* storage unavailable — the draft just won't survive a reload */
  }
}

type SavedScreen = Partial<ScreenDraft> & { sizeLabel?: string };

/** Drafts saved before venue types and the current display types: keep what still applies. */
export function upgradeDraft(saved: Partial<SpaceDraft>): SpaceDraft {
  const blank = emptyDraft();
  return {
    ...blank,
    ...saved,
    venueType: isVenueType(saved.venueType ?? "") ? saved.venueType! : "",
    country: saved.country || blank.country,
    screens: ((saved.screens ?? blank.screens) as SavedScreen[]).map(({ sizeLabel, ...screen }) => ({
      ...emptyScreen(),
      ...screen,
      displayType: isDisplayType(screen.displayType ?? "") ? screen.displayType! : "",
      sizeInches: screen.sizeInches ?? String(parseInches(sizeLabel) ?? ""),
    })),
  };
}

export function loadDraft(): { draft: SpaceDraft; step: StepKey } | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { draft: SpaceDraft; step: StepKey };
    if (!parsed?.draft) return null;
    return { ...parsed, draft: upgradeDraft(parsed.draft) };
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* no-op */
  }
}
