import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Plus } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import type { Booking, Campaign } from "@/components/campaigns/campaignData";
import { useBookingPlaces } from "@/components/campaigns/useBookingPlaces";
import { api } from "@/lib/api";
import { AddFundsDialog } from "@/components/wallet/AddFundsDialog";
import { BalanceCard } from "@/components/wallet/BalanceCard";
import { FundsByCampaign } from "@/components/wallet/FundsByCampaign";
import { TransactionPanel } from "@/components/wallet/TransactionPanel";
import { TransactionsTable, type TxInfo } from "@/components/wallet/TransactionsTable";
import { Banner, IconButton, WalletButton } from "@/components/wallet/WalletBits";
import { FirstVisit, WalletLoading } from "@/components/wallet/WalletStates";
import {
  balancesAfter, cancelBreakdown, fundsByCampaign, linkHolds, returnReason, txBookingId, txKind, txStatus,
  walletTotals, walletView, type Wallet as WalletRow, type WalletTx,
} from "@/components/wallet/walletData";

const NOT_FOUND = "Wallet not found";
const HIDDEN = "••••••";

export default function Wallet() {
  const [hidden, setHidden] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openTx, setOpenTx] = useState<WalletTx | null>(null);

  // Same key as the booking and offer dialogs, so a top-up anywhere refreshes every balance.
  const walletQ = useQuery<WalletRow>({
    queryKey: ["wallet"],
    queryFn: () => api.get<WalletRow>("/api/wallet"),
    retry: false,
  });
  // The API creates a wallet at sign-up, so "not found" shouldn't happen; if it does, treat it as a first visit.
  const walletMissing = walletQ.error?.message === NOT_FOUND;
  const txQ = useQuery<WalletTx[]>({
    queryKey: ["wallet-transactions"],
    queryFn: () => api.get<WalletTx[]>("/api/wallet/transactions"),
    enabled: walletQ.isSuccess,
    retry: false,
  });
  const campaignsQ = useQuery<Campaign[]>({ queryKey: ["campaigns"], queryFn: () => api.get<Campaign[]>("/api/campaigns") });
  const bookingsQ = useQuery<Booking[]>({ queryKey: ["bookings"], queryFn: () => api.get<Booking[]>("/api/bookings") });

  const campaigns = useMemo(() => campaignsQ.data ?? [], [campaignsQ.data]);
  // Only bookings for this advertiser's own campaigns count towards their wallet.
  const bookings = useMemo(() => {
    const mine = new Set(campaigns.map(c => c.id));
    return (bookingsQ.data ?? []).filter(b => mine.has(b.campaign_id));
  }, [bookingsQ.data, campaigns]);
  const txs = useMemo(() => txQ.data ?? [], [txQ.data]);

  const bookingById = useMemo(() => new Map(bookings.map(b => [b.id, b])), [bookings]);
  const campaignById = useMemo(() => new Map(campaigns.map(c => [c.id, c])), [campaigns]);
  const holdLinks = useMemo(() => linkHolds(txs, bookings), [txs, bookings]);

  const bookingIdOf = useCallback((t: WalletTx) => txBookingId(t) ?? holdLinks.get(t.id) ?? null, [holdLinks]);
  const bookingOf = useCallback((t: WalletTx) => {
    const id = bookingIdOf(t);
    return id == null ? undefined : bookingById.get(id);
  }, [bookingIdOf, bookingById]);

  const txBookings = useMemo(
    () => [...new Set(txs.map(bookingIdOf))].map(id => (id == null ? undefined : bookingById.get(id))).filter((b): b is Booking => !!b),
    [txs, bookingIdOf, bookingById],
  );
  const { place } = useBookingPlaces(txBookings);

  const totals = walletTotals(walletQ.data ?? null, bookings);
  const afterById = useMemo(() => balancesAfter(txs, totals.available), [txs, totals.available]);

  const info = useCallback((t: WalletTx): TxInfo => {
    const b = bookingOf(t);
    const ref = t.booking;
    const p = b ? place(b) : undefined;
    const spaceName = ref?.space_name ?? p?.name;
    const screens = ref?.screen_names?.length ? ref.screen_names.join(", ") : p?.screen;
    const screen = [spaceName, screens].filter(Boolean).join(", ") || undefined;
    const campaign = b ? campaignById.get(b.campaign_id) : ref?.campaign_id != null ? campaignById.get(ref.campaign_id) : undefined;
    const campaignName = campaign?.name ?? ref?.campaign_name ?? undefined;
    const bookingId = bookingIdOf(t);

    let title: string;
    if (txKind(t) === "deposit") title = "Added funds";
    else if (screen) title = screen;
    else if (bookingId != null) title = `Booking #${bookingId}`;
    else if (txKind(t) === "hold") title = "Held from your available balance";
    else title = "Booking request";

    const breakdown = cancelBreakdown(t, b, txs);
    return {
      title,
      sub: txKind(t) === "deposit" ? undefined : campaignName,
      campaign,
      campaignName,
      screen,
      bookingId,
      booking: b,
      status: txStatus(t, b, spaceName),
      balanceAfter: afterById.get(t.id),
      reason: returnReason(t, b),
      breakdown,
    };
  }, [bookingOf, bookingIdOf, place, campaignById, afterById, txs]);

  const mask = useCallback((s: string) => (hidden ? HIDDEN : s), [hidden]);

  const funds = useMemo(() => fundsByCampaign(campaigns, bookings), [campaigns, bookings]);
  const loading = walletQ.isLoading || (walletQ.isSuccess && txQ.isLoading) || campaignsQ.isLoading || bookingsQ.isLoading;
  const failed = (walletQ.isError && !walletMissing) || txQ.isError || campaignsQ.isError || bookingsQ.isError;
  const loadError = (walletMissing ? null : walletQ.error) ?? txQ.error ?? campaignsQ.error ?? bookingsQ.error;
  const retry = () => {
    void walletQ.refetch(); void txQ.refetch(); void campaignsQ.refetch(); void bookingsQ.refetch();
  };
  const view = walletView(walletMissing, totals, txs.length);

  const firstVisit = !loading && !failed && view === "first-visit";

  // One layout for every state, with the dialogs always in the same place: a first top-up turns the
  // first-visit screen into the wallet page, and the Add funds dialog must survive that to show "Funds added".
  return (
    <AppLayout activeNav="wallet">
      {firstVisit ? <FirstVisit onAdd={() => setAdding(true)} /> : (
      <div className="mx-auto flex w-full max-w-[1164px] flex-col gap-6 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="m-0 text-ds-heading-lg text-ds-text-primary">Wallet</h1>
          <div className="flex items-center gap-2">
            {!loading && !failed && (
              <IconButton
                icon={hidden ? EyeOff : Eye}
                label={hidden ? "Show balances" : "Hide balances"}
                aria-pressed={hidden}
                onClick={() => setHidden(h => !h)}
              />
            )}
            <WalletButton variant="primary" lead disabled={loading || failed} onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />Add funds
            </WalletButton>
          </div>
        </div>

        {loading ? (
          <WalletLoading />
        ) : failed ? (
          <Banner tone="critical" title="Couldn't load your wallet"
            action={<WalletButton size="sm" onClick={retry}>Try again</WalletButton>}>
            {loadError?.message ?? "Something went wrong."}
          </Banner>
        ) : (
          <>
            {view === "all-on-hold" && (
              <Banner tone="warning" title="You can't send new booking requests"
                action={<WalletButton size="sm" onClick={() => setAdding(true)}>Add funds</WalletButton>}>
                Your available balance is $0.00. Ads you've already booked keep playing. Add funds to book screens for your next campaign.
              </Banner>
            )}
            {view === "empty" && (
              <Banner tone="warning" title="Your wallet is empty"
                action={<WalletButton size="sm" onClick={() => setAdding(true)}>Add funds</WalletButton>}>
                Add funds to book screens for your next campaign. The amount is held when you send a request and paid to the broadcaster as your ads play.
              </Banner>
            )}
            <BalanceCard totals={totals} mask={mask} />
            <FundsByCampaign rows={funds} mask={mask} />
            {(view !== "empty" || txs.length > 0) && (
              <TransactionsTable txs={txs} campaigns={campaigns} bookings={bookings} info={info}
                mask={mask} openId={openTx?.id ?? null} onOpen={setOpenTx} />
            )}
          </>
        )}
      </div>
      )}
      <TransactionPanel tx={openTx} info={info} mask={mask} onClose={() => setOpenTx(null)} />
      <AddFundsDialog open={adding} onOpenChange={setAdding} available={walletMissing ? 0 : totals.available} mask={mask} />
    </AppLayout>
  );
}
