import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Offer } from "./campaignData";

/** The offer a `?offer=<id>` link points at, if it's one of this campaign's offers. */
export function pickOffer(param: string | null, offers: Offer[]): Offer | null {
  if (!param || !/^\d+$/.test(param)) return null;
  const id = Number(param);
  return offers.find(o => Number(o.id) === id) ?? null;
}

/**
 * Opens the offer a link points at (/campaigns/:id?offer=:offerId, used by the dashboard list
 * and emails), then drops the parameter so closing the dialog or going back doesn't reopen it.
 * A stale link (offer gone, or another campaign's) just says so.
 */
export function useOfferDeepLink(campaignId: number, open: (offer: Offer) => void) {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("offer");
  // Same key as the campaign page's offers query, so this shares its request.
  const { data: offers, isSuccess, isFetching, isError } = useQuery<Offer[]>({
    queryKey: ["campaign-offers", campaignId],
    queryFn: () => api.get<Offer[]>(`/api/campaigns/${campaignId}/offers`),
    enabled: !!wanted,
  });

  useEffect(() => {
    if (!wanted || isFetching || !(isSuccess || isError)) return;
    const offer = isSuccess ? pickOffer(wanted, offers) : null;
    if (offer) open(offer);
    else toast(isError ? "Couldn't open that offer. Try again in a moment." : "That offer isn't available any more.");
    setParams(p => { const next = new URLSearchParams(p); next.delete("offer"); return next; }, { replace: true });
  }, [wanted, isSuccess, isError, isFetching, offers, open, setParams]);
}
