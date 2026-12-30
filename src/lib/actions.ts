// The "Needs your action" list: what only this user can resolve, from GET /api/actions.
// The backend sorts it (soonest deadline first, then items with no deadline) and tags each item
// with its role; the frontend keeps that order and only turns items into rows and links.

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { fmtRange } from "@/components/campaigns/campaignData";
import { fmtPrice } from "@/components/browse/browseData";
import type { StatusTone } from "@/components/booking/bookingStatus";

export type ActionType = "request_slot" | "swap_review" | "offer" | "turned_down_slot" | "rejected_ad" | "missing_ad";
export type ActionRole = "advertiser" | "broadcaster";

export type ActionItem = {
  id: string;
  type: ActionType;
  role: ActionRole;
  /** When it times out (ISO). Can already be past until the daily job runs; it's still actionable then. */
  deadline: string | null;
  booking_id?: number;
  booking_slot_id?: number;
  slot_id?: number;
  asset_id?: number;
  offer_id?: number;
  campaign_id?: number;
  context: {
    campaign_name?: string | null;
    space_name?: string | null;
    space_names?: (string | null)[];
    screen_label?: string | null;
    slot_label?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    price?: number | null;
    proposed_total?: number | null;
    advertiser_name?: string | null;
    broadcaster_name?: string | null;
    self_booking?: boolean;
    /** request_slot: the request has ads but none is active, so its last slot can't be approved yet. */
    waiting_on_ad?: boolean;
    uploaded_at?: string | null;
  };
};

export type ActionList = { count: number; items: ActionItem[] };

export const ACTIONS_KEY = ["actions"] as const;

/**
 * One shared query for the dashboard list and the nav count, so it's one request. The nav reads
 * it with the default staleTime; the dashboard passes refetchOnMount "always" so a handled item
 * is gone when you come back to it.
 */
export function useActionItems(enabled: boolean, opts: { refetchOnMount?: boolean | "always" } = {}) {
  return useQuery<ActionList>({
    queryKey: ACTIONS_KEY,
    queryFn: () => api.get<ActionList>("/api/actions"),
    enabled,
    staleTime: 60_000,
    retry: 1,
    ...opts,
  });
}

/**
 * Call after anything that can add or settle an item (an answer, a new ad, a new request), so the
 * nav count is right on the page you're on. Not awaited: nobody should wait for a count.
 */
export function refreshActionItems(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ACTIONS_KEY });
}

/** Where each item is resolved. */
export function actionHref(item: ActionItem): string | null {
  if (item.type === "offer") {
    return item.campaign_id != null && item.offer_id != null ? `/campaigns/${item.campaign_id}?offer=${item.offer_id}` : null;
  }
  return item.booking_id != null ? `/bookings/${item.booking_id}` : null;
}

/** Time left before the deadline, toned the way the bookings table does it; "Due now" once it's past. */
export function deadlineLabel(deadline: string | null, now = Date.now()): { text: string; tone: StatusTone } | null {
  if (!deadline) return null;
  const ms = new Date(deadline).getTime() - now;
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return { text: "Due now", tone: "danger" };
  const h = Math.floor(ms / 3_600_000);
  return {
    text: h < 1 ? "Under 1 hour left" : `${h} hour${h === 1 ? "" : "s"} left`,
    tone: h > 24 ? "neutral" : h > 12 ? "warning" : "danger",
  };
}

export const ROLE_LABEL: Record<ActionRole, string> = { advertiser: "Advertiser", broadcaster: "Broadcaster" };

const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

const dates = (c: ActionItem["context"]) => (c.start_date && c.end_date ? fmtRange(c.start_date, c.end_date) : null);

/** The row's title and the line under it. */
export function describeAction(item: ActionItem): { title: string; detail: string } {
  const c = item.context ?? {};
  const campaign = c.campaign_name || "your campaign";
  switch (item.type) {
    case "request_slot":
      return {
        title: c.self_booking ? "Answer your own booking request" : `Answer ${c.advertiser_name || "an advertiser"}'s request`,
        detail: join([
          c.space_name, c.screen_label, c.slot_label, dates(c), c.price != null && fmtPrice(c.price),
          c.waiting_on_ad && "Waiting for the advertiser's ad",
        ]),
      };
    case "swap_review":
      return { title: `Review the new ad for ${campaign}`, detail: join([c.space_name, dates(c), "The current ad keeps playing until you decide"]) };
    case "offer":
      return {
        title: `Answer ${c.broadcaster_name || "a broadcaster"}'s offer for ${campaign}`,
        detail: join([(c.space_names ?? []).filter(Boolean).join(", "), dates(c), c.proposed_total != null && fmtPrice(c.proposed_total)]),
      };
    case "turned_down_slot":
      return {
        title: "Drop or move a time slot that wasn't approved",
        detail: join([campaign, c.space_name, c.screen_label, c.slot_label, dates(c)]),
      };
    case "rejected_ad":
      return { title: `Your new ad for ${campaign} wasn't approved`, detail: join([c.space_name, "The current ad keeps playing. Upload or pick another ad to replace it"]) };
    case "missing_ad":
      return {
        title: `Add an ad to your request for ${campaign}`,
        detail: join([c.space_name, dates(c), "The owner can't approve it until it has an active ad"]),
      };
    default:
      return { title: "Something needs you", detail: "" };
  }
}
