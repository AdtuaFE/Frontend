/**
 * How a space and its screens are described. A space is the venue, so it has a venue type; a
 * screen is a display that can run the player, so it has a display type. The values are the
 * ones the API accepts.
 */

export const VENUE_TYPES = [
  "shopping_mall", "gym", "transit_station", "restaurant", "bar", "office_building", "street_facing",
  "airport", "hotel", "cinema", "stadium", "university", "healthcare", "other",
] as const;

const VENUE_LABEL: Record<string, string> = {
  shopping_mall: "Shopping mall", gym: "Gym", transit_station: "Transit station", restaurant: "Restaurant",
  bar: "Bar", office_building: "Office building", street_facing: "Street facing", airport: "Airport",
  hotel: "Hotel", cinema: "Cinema", stadium: "Stadium", university: "University", healthcare: "Healthcare",
  other: "Other",
};
export const venueLabel = (v: string) => VENUE_LABEL[v] ?? v.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());

export const DISPLAY_TYPES = [
  { value: "lcd", label: "TV or monitor" },
  { value: "digital_led", label: "LED wall or sign" },
  { value: "projection", label: "Projector" },
] as const;

export const displayTypeLabel = (v: string) => DISPLAY_TYPES.find(d => d.value === v)?.label ?? v;

export const isVenueType = (v: string) => (VENUE_TYPES as readonly string[]).includes(v);
export const isDisplayType = (v: string) => DISPLAY_TYPES.some(d => d.value === v);

/** The API still requires a space type; every space Adtua can play ads on is this one. */
export const SPACE_TYPE = "digital_screen";

/** Inches read from a size label like `55"`, `55 in` or `55-inch`; null for anything else. */
export function parseInches(label: string | null | undefined): number | null {
  const m = label?.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:"|”|in\b|inch)/i);
  return m ? Number(m[1]) : null;
}

/** The size label to save, in the form `parseInches` and the Browse size filter read. */
export const inchesLabel = (inches: string) => (inches.trim() ? `${Number(inches)}"` : undefined);

export type ScreenSpecs = { displayType: string; widthPx: string; heightPx: string; sizeInches: string };
export type SpecErrors = Partial<Record<"displayType" | "widthPx" | "heightPx" | "sizeInches", string>>;

/** What's wrong with a screen's details. Resolution and size may be left empty. */
export function specErrors({ displayType, widthPx, heightPx, sizeInches }: ScreenSpecs): SpecErrors {
  const errors: SpecErrors = {};
  if (!isDisplayType(displayType)) errors.displayType = "Pick a display type";
  const pixels = (v: string) => /^\d+$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 100_000;
  if (widthPx.trim() && !pixels(widthPx)) errors.widthPx = "Enter a whole number of pixels";
  if (heightPx.trim() && !pixels(heightPx)) errors.heightPx = "Enter a whole number of pixels";
  if (!errors.widthPx && !errors.heightPx && !!widthPx.trim() !== !!heightPx.trim()) {
    errors[widthPx.trim() ? "heightPx" : "widthPx"] = "Enter both the width and the height";
  }
  const inches = Number(sizeInches);
  if (sizeInches.trim() && !(inches > 0 && inches <= 10_000)) errors.sizeInches = "Enter the size in inches";
  return errors;
}
