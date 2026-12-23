// Who sees what on the Bookings page. Having both roles doesn't change who owns a screen: the
// bookings on your own screens always get the owner view (with the review sheet), and the ones
// you placed on other people's screens get the advertiser list. A self-booking (your campaign on
// your own screen) reaches you as the owner like any request, tagged so you can tell.

export type SplitInput = { id: number; broadcaster_id: number; campaign_id: number };

export type BookingsSplit<B extends SplitInput> = {
  /** Bookings on the user's own screens, for the owner view; null when they don't own screens. */
  owner: B[] | null;
  /** Bookings the user placed on other people's screens; null when they don't advertise. */
  mine: B[] | null;
  /** Owner-side bookings that come from the user's own campaigns. */
  selfIds: Set<number>;
};

export function splitBookings<B extends SplitInput>(
  bookings: B[],
  userId: number | undefined,
  roles: { isAdvertiser: boolean; isBroadcaster: boolean },
  myCampaignIds: Iterable<number> = [],
): BookingsSplit<B> {
  const ownCampaigns = new Set(myCampaignIds);
  const onMyScreens = (b: B) => userId != null && b.broadcaster_id === userId;
  const owner = roles.isBroadcaster ? bookings.filter(onMyScreens) : null;
  const mine = roles.isAdvertiser ? bookings.filter(b => !onMyScreens(b)) : null;
  const selfIds = new Set(roles.isAdvertiser && owner ? owner.filter(b => ownCampaigns.has(b.campaign_id)).map(b => b.id) : []);
  return { owner, mine, selfIds };
}

/** The request a `?open=<id>` link points at, or null when the link is malformed. */
export function openParam(value: string | null): number | null {
  return value && /^\d+$/.test(value) ? Number(value) : null;
}
