import { useCallback, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import { userRoles } from "@/lib/roles";
import { api } from "@/lib/api";
import { BroadcasterBookings, type BroadcasterBooking } from "@/components/booking/BroadcasterBookings";
import { openParam, splitBookings } from "@/components/booking/bookingsSplit";
import { useSpaceNames } from "@/components/booking/useSpaceNames";
import { fmtPrice } from "@/components/browse/browseData";
import { fmtRange } from "@/components/campaigns/campaignData";

type Booking = {
  id: number;
  campaign_id: number;
  space_id: number;
  broadcaster_id: number;
  status: string;
  start_date: string;
  end_date: string;
  total_price: number | null;
  space_name?: string;
  campaign_name?: string;
};

const STATUS_COLORS: Record<string, string> = {
  pending:   "bg-yellow-100 text-yellow-700",
  accepted:  "bg-green-100 text-green-700",
  rejected:  "bg-red-100 text-red-700",
  cancelled: "bg-muted text-muted-foreground",
  completed: "bg-blue-100 text-blue-700",
};

const Bookings = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isAdvertiser, isBroadcaster, isDual } = userRoles(user);

  // /api/bookings returns every booking the user is party to — either placed as an
  // advertiser or landing on a space they broadcast. For dual-role users that's a single
  // merged list, so split it by comparing broadcaster_id to the current user's id rather
  // than firing two queries (which would double up bookings under both headings).
  const { data: bookings = [], isLoading } = useQuery<Booking[]>({
    queryKey: ["bookings"],
    queryFn: () => api.get<Booking[]>("/api/bookings"),
    enabled: isAdvertiser || isBroadcaster,
  });

  // Your own campaigns, to tag a self-booking on your own screen.
  const { data: myCampaigns = [] } = useQuery<{ id: number }[]>({
    queryKey: ["campaigns"],
    queryFn: () => api.get<{ id: number }[]>("/api/campaigns"),
    enabled: isDual,
  });
  // Having both roles doesn't change who owns a screen: requests on your screens get the owner view.
  const { owner, mine, selfIds } = splitBookings(bookings, user?.id, { isAdvertiser, isBroadcaster }, myCampaigns.map(c => c.id));
  const advertiserBookings = mine ?? [];
  const spaceName = useSpaceNames(advertiserBookings.map(b => b.space_id));

  // /bookings?open=<id> opens that request (its review sheet when it's waiting on you).
  const [params, setParams] = useSearchParams();
  const openId = openParam(params.get("open"));
  const clearOpen = useCallback(
    () => setParams(p => { const next = new URLSearchParams(p); next.delete("open"); return next; }, { replace: true }),
    [setParams],
  );
  useEffect(() => {
    // No owner view (advertisers only): the booking page is where the request lives.
    if (openId != null && !isLoading && !isBroadcaster) navigate(`/bookings/${openId}`, { replace: true });
  }, [openId, isLoading, isBroadcaster, navigate]);

  if (isLoading) {
    return (
      <AppLayout activeNav="bookings">
        <div className="flex items-center justify-center py-40 text-muted-foreground text-sm">
          Loading bookings…
        </div>
      </AppLayout>
    );
  }

  const ownerView = (dual: boolean) => (
    <BroadcasterBookings
      bookings={(owner ?? []) as unknown as BroadcasterBooking[]}
      title={dual ? "Requests on your screens" : "Bookings"}
      titleLevel={dual ? 2 : 1}
      selfIds={selfIds}
      openId={openId}
      onOpened={clearOpen}
    />
  );

  // Screen owners get the requests view: what's waiting on them, approved and past.
  if (isBroadcaster && !isAdvertiser) {
    return <AppLayout activeNav="bookings">{ownerView(false)}</AppLayout>;
  }

  return (
    <AppLayout activeNav="bookings">
      <div className="max-w-6xl mx-auto space-y-10">
        <div>
          <h1 className="text-3xl font-bold">Bookings</h1>
          <p className="mt-1 text-muted-foreground">All your ad space bookings in one place.</p>
        </div>

        {/* Dual-role: requests on your own screens, in the owner view */}
        {isDual && ownerView(true)}

        {/* Advertiser: their outgoing bookings */}
        {isAdvertiser && (
          <section>
            {isDual && <h2 className="text-xl font-semibold leading-7 mb-4">Your bookings</h2>}
            {advertiserBookings.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {advertiserBookings.map(b => (
                  <Card key={b.id} className="cursor-pointer hover:border-[#3a47c2] transition-colors"
                    onClick={() => navigate(`/bookings/${b.id}`)}>
                    <CardContent className="pt-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground">Booking #{b.id}</p>
                          <h3 className="font-semibold text-sm mt-0.5">{spaceName(b.space_id)}</h3>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_COLORS[b.status] ?? 'bg-muted text-muted-foreground'}`}>
                          {b.status}
                        </span>
                      </div>
                      <p className="mt-3 text-sm text-muted-foreground">{fmtRange(b.start_date, b.end_date)}</p>
                      {b.total_price != null && (
                        <p className="mt-1 text-sm text-muted-foreground">
                          Total: <span className="font-medium text-foreground">{fmtPrice(b.total_price)}</span>
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">
                No bookings yet. Browse spaces and book an ad slot to get started.
              </div>
            )}
          </section>
        )}

      </div>
    </AppLayout>
  );
};

export default Bookings;
