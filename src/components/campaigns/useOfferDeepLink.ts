import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Offer } from "./campaignData";

/**
 * What a `?offer=<id>` link leads to: the offer when it's one of this campaign's and still waiting
 * for an answer, otherwise why it can't be opened. Links live on in emails after the answer.
 */
export function resolveOfferLink(param: string, offers: Offer[]): { offer: Offer } | { message: string } {
  const offer = /^\d+$/.test(param) ? offers.find(o => Number(o.id) === Number(param)) : undefined;
  if (offer?.status === "pending") return { offer };
  if (offer?.status === "accepted") return { message: "You already accepted that offer." };
  if (offer?.status === "rejected") return { message: "You already declined that offer." };
  return { message: "That offer isn't available any more." };
}

/**
 * Opens the offer a link points at (/campaigns/:id?offer=:offerId, used by the dashboard list
 * and emails), then drops the parameter so closing the dialog or going back doesn't reopen it.
 * A stale link (already answered, expired, gone, or another campaign's) just says so.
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
    const link = isSuccess ? resolveOfferLink(wanted, offers) : { message: "Couldn't open that offer. Try again in a moment." };
    if ("offer" in link) open(link.offer);
    else toast(link.message);
    setParams(p => { const next = new URLSearchParams(p); next.delete("offer"); return next; }, { replace: true });
  }, [wanted, isSuccess, isError, isFetching, offers, open, setParams]);
}
