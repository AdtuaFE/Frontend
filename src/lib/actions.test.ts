import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ACTIONS_KEY, ROLE_LABEL, actionHref, deadlineLabel, describeAction, refreshActionItems, type ActionItem, type ActionList } from "./actions";
import { resolveOfferLink } from "@/components/campaigns/useOfferDeepLink";
import type { Offer } from "@/components/campaigns/campaignData";

const item = (over: Partial<ActionItem>): ActionItem => ({
  id: "x", type: "request_slot", role: "broadcaster", deadline: null, context: {}, ...over,
});

// The server's response as the contract shows it: already sorted, soonest deadline first.
const response: ActionList = {
  count: 3,
  items: [
    item({ id: "request_slot:812:4410", deadline: "2026-12-25T00:00:00.000Z", booking_id: 812,
      context: { advertiser_name: "Acme Advertising", space_name: "Main Street Gym", screen_label: "Lobby", slot_label: "Prime", start_date: "2027-03-01", end_date: "2027-03-31", price: 25, self_booking: false } }),
    item({ id: "offer:9", type: "offer", role: "advertiser", deadline: "2026-12-26T00:00:00.000Z", offer_id: 9, campaign_id: 4,
      context: { campaign_name: "Spring launch", broadcaster_name: "Main Street Gym Ltd", space_names: ["Main Street Gym", "Gym 2"], start_date: "2027-03-01", end_date: "2027-03-31", proposed_total: 120 } }),
    item({ id: "swap_review:5:31", type: "swap_review", booking_id: 5, asset_id: 31, context: { campaign_name: "Spring launch", space_name: "Main Street Gym" } }),
  ],
};

describe("Needs your action", () => {
  it("keeps the server's order (soonest deadline first, then no deadline)", () => {
    // Rows are rendered straight from items: nothing re-sorts them.
    expect(response.items.map(i => i.id)).toEqual(["request_slot:812:4410", "offer:9", "swap_review:5:31"]);
    expect(response.items.map(i => i.deadline === null)).toEqual([false, false, true]);
  });

  it("links each type to where it's resolved", () => {
    expect(actionHref(item({ type: "request_slot", booking_id: 812 }))).toBe("/bookings/812");
    expect(actionHref(item({ type: "swap_review", booking_id: 5 }))).toBe("/bookings/5");
    expect(actionHref(item({ type: "turned_down_slot", role: "advertiser", booking_id: 7 }))).toBe("/bookings/7");
    expect(actionHref(item({ type: "rejected_ad", role: "advertiser", booking_id: 8 }))).toBe("/bookings/8");
    expect(actionHref(item({ type: "offer", role: "advertiser", campaign_id: 4, offer_id: 9 }))).toBe("/campaigns/4?offer=9");
    expect(actionHref(item({ type: "offer", role: "advertiser", campaign_id: 4 }))).toBeNull();
    expect(actionHref(item({ type: "request_slot" }))).toBeNull();
  });

  it("counts down to the deadline and says Due now once it's past", () => {
    const deadline = "2026-12-25T00:00:00.000Z";
    const at = (iso: string) => new Date(iso).getTime();
    expect(deadlineLabel(deadline, at("2026-12-23T00:00:00Z"))).toEqual({ text: "48 hours left", tone: "neutral" });
    expect(deadlineLabel(deadline, at("2026-12-24T06:00:00Z"))).toEqual({ text: "18 hours left", tone: "warning" });
    expect(deadlineLabel(deadline, at("2026-12-24T23:00:00Z"))).toEqual({ text: "1 hour left", tone: "danger" });
    expect(deadlineLabel(deadline, at("2026-12-24T23:30:00Z"))).toEqual({ text: "Under 1 hour left", tone: "danger" });
    // Past the deadline but before the daily job runs: still actionable.
    expect(deadlineLabel(deadline, at("2026-12-25T00:00:00Z"))).toEqual({ text: "Due now", tone: "danger" });
    expect(deadlineLabel(deadline, at("2026-12-25T03:00:00Z"))).toEqual({ text: "Due now", tone: "danger" });
    expect(deadlineLabel(null)).toBeNull();
  });

  it("tags rows with their role", () => {
    expect(ROLE_LABEL[response.items[0].role]).toBe("Broadcaster");
    expect(ROLE_LABEL[response.items[1].role]).toBe("Advertiser");
  });

  it("describes each row in plain words", () => {
    expect(describeAction(response.items[0])).toEqual({
      title: "Answer Acme Advertising's request",
      detail: "Main Street Gym · Lobby · Prime · Mar 1 to Mar 31 · $25.00",
    });
    expect(describeAction(item({ context: { self_booking: true, advertiser_name: "Me" } })).title).toBe("Answer your own booking request");
    expect(describeAction(response.items[1])).toEqual({
      title: "Answer Main Street Gym Ltd's offer for Spring launch",
      detail: "Main Street Gym, Gym 2 · Mar 1 to Mar 31 · $120.00",
    });
    expect(describeAction(item({ type: "turned_down_slot", context: { campaign_name: "Spring launch", space_name: "Gym" } })).title)
      .toBe("Drop or move a time slot that wasn't approved");
    expect(describeAction(item({ type: "rejected_ad", context: {} })).title).toBe("Your new ad for your campaign wasn't approved");
  });

  it("asks the advertiser for an ad, and tells the owner the request is waiting for one", () => {
    const missing = item({ id: "missing_ad:44", type: "missing_ad", role: "advertiser", booking_id: 44,
      deadline: "2026-12-25T00:00:00.000Z",
      context: { campaign_name: "Spring launch", space_name: "Main Street Gym", start_date: "2027-03-01", end_date: "2027-03-31" } });
    expect(describeAction(missing)).toEqual({
      title: "Add an ad to your request for Spring launch",
      detail: "Main Street Gym · Mar 1 to Mar 31 · The owner can't approve it until it has an active ad",
    });
    expect(actionHref(missing)).toBe("/bookings/44");

    const waiting = { ...response.items[0], context: { ...response.items[0].context, waiting_on_ad: true } };
    expect(describeAction(waiting).detail).toBe("Main Street Gym · Lobby · Prime · Mar 1 to Mar 31 · $25.00 · Waiting for the advertiser's ad");
    expect(describeAction(item({ type: "rejected_ad", context: {} })).detail).toBe("The current ad keeps playing. Upload or pick another ad to replace it");
  });
});

describe("offer deep link", () => {
  const offers = [
    { id: 9, status: "pending" }, { id: 12, status: "accepted" }, { id: 13, status: "rejected" },
    { id: 14, status: "cancelled" }, { id: 15, status: "expired" },
  ] as Offer[];
  const gone = { message: "That offer isn't available any more." };
  it("opens the offer the link points at", () => {
    expect(resolveOfferLink("9", offers)).toEqual({ offer: offers[0] });
  });
  it("doesn't open an offer you already answered", () => {
    expect(resolveOfferLink("12", offers)).toEqual({ message: "You already accepted that offer." });
    expect(resolveOfferLink("13", offers)).toEqual({ message: "You already declined that offer." });
  });
  it("doesn't open one that was taken back or ran out", () => {
    expect(resolveOfferLink("14", offers)).toEqual(gone);
    expect(resolveOfferLink("15", offers)).toEqual(gone);
  });
  it("ignores an unknown or malformed link", () => {
    expect(resolveOfferLink("99", offers)).toEqual(gone);
    expect(resolveOfferLink("9abc", offers)).toEqual(gone);
    expect(resolveOfferLink("", offers)).toEqual(gone);
  });
});

describe("refreshing the list", () => {
  it("marks the list out of date and leaves other queries alone", () => {
    const client = new QueryClient();
    client.setQueryData(ACTIONS_KEY, response);
    client.setQueryData(["bookings"], []);
    refreshActionItems(client);
    expect(client.getQueryState(ACTIONS_KEY)?.isInvalidated).toBe(true);
    expect(client.getQueryState(["bookings"])?.isInvalidated).toBe(false);
  });
});
