// Board 8b: cancelling a scheduled or playing booking. The fee always shows before the advertiser
// confirms, straight from the backend's preview, never worked out here.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { fmtPrice } from "@/components/browse/browseData";
import { Btn } from "@/components/browse/primitives";
import { daysIn, fmtSpan, isoOf } from "./bookingFlow";
import { DecisionDialog, DialogSection, MoneyRows, MoneySkeleton, Notice, Subject } from "./DecisionDialog";
import {
  ago, cancelBooking, cancelNotice, feeBreakdown, fetchCancelPreview, fmtWhen, hoursUntil, inGrace, isConflict, minus,
  previewWentStale, startsIn,
} from "./slotActions";

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

export function CancelBookingDialog({
  open, onOpenChange, bookingId, screenTitle, name, slotNames, startDate, endDate, acceptedAt, fromOffer, booked,
  partlyReleased, onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId: number;
  /** "Cedar Gym, Lobby screen" */
  screenTitle: string;
  /** The broadcaster's space name, for "Cedar Gym gets the slots back". */
  name: string;
  /** "Lunch and Evenings" */
  slotNames: string;
  startDate: string;
  endDate: string;
  acceptedAt: string | null | undefined;
  /** Came from a broadcaster's offer: the backend doesn't adjust the fee for review time there. */
  fromOffer: boolean;
  /** Value of the time slots still booked (approved or paused). */
  booked: number;
  /** Some time slots were already released, so the first row isn't the whole booking. */
  partlyReleased: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const { data: preview, isError, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["cancel-preview", bookingId],
    queryFn: () => fetchCancelPreview(bookingId),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    // The fee creeps up as the start gets closer and the free window has a hard end, so a sheet
    // left open keeps its numbers fresh.
    refetchInterval: open ? 60_000 : false,
  });

  const today = isoOf(new Date());
  const start = startDate.slice(0, 10);
  const end = endDate.slice(0, 10);
  const started = today >= start;
  const fee = preview ? feeBreakdown(preview, booked, started) : null;
  const grace = !!preview && inGrace(preview);
  const notice = fee ? cancelNotice(fee, { started, grace, hoursToStart: hoursUntil(start) }) : null;

  const when = notice === "grace" && acceptedAt
    ? `Approved ${ago(acceptedAt)}.`
    : started
      ? `Day ${daysIn(start, today, EVERY_DAY)} of ${daysIn(start, end, EVERY_DAY)}.`
      : `${startsIn(start, today)}.`;

  const rows: [string, string][] = [];
  if (fee) {
    rows.push([partlyReleased ? "Time slots still booked" : "Booking total", fmtPrice(fee.left + fee.played)]);
    // Days a slot sat paused are settled too, so this covers them as well as real plays.
    if (fee.played > 0) rows.push(["Already played or paused", minus(fmtPrice(fee.played))]);
    rows.push(fee.fee > 0
      ? [`Cancellation fee, ${fee.feePct}%${fee.played > 0 ? " of what's left" : ""}`, minus(fmtPrice(fee.fee))]
      : ["Cancellation fee", fmtPrice(0)]);
    rows.push(["Back to your balance", fmtPrice(fee.refund)]);
  }

  const confirm = async () => {
    if (!preview) return;
    // The numbers on screen were free, but the free window has closed since: show the real fee first.
    if (previewWentStale(preview, dataUpdatedAt)) {
      await refetch();
      toast.info("Free cancellation just ended. Check the new amount before you cancel.");
      return;
    }
    setBusy(true);
    try {
      // The backend refuses (409) if the fee would now be higher than the one on screen.
      await cancelBooking(bookingId, preview.broadcaster_credit);
      await onDone();
      toast.success("Booking cancelled");
      onOpenChange(false);
    } catch (err) {
      // Nothing was cancelled. Reload so the page and the numbers show what's true now.
      await onDone();
      if (isConflict(err)) {
        await refetch();
        toast.info(err instanceof Error ? err.message : "Check the new numbers before you cancel.");
      } else {
        toast.error(err instanceof Error ? err.message : "Couldn't cancel the booking");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <DecisionDialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }} title="Cancel this booking?"
      footer={<>
        <Btn disabled={busy} onClick={() => onOpenChange(false)}>Keep booking</Btn>
        <Btn variant="danger" disabled={busy || !preview} onClick={confirm}>{busy ? "Cancelling…" : "Cancel booking"}</Btn>
      </>}>
      <DialogSection>
        <Subject name={screenTitle} detail={`${slotNames}, ${fmtSpan(start, end)}. ${when}`} />
      </DialogSection>
      <DialogSection title="What you get back">
        {isError ? (
          <Notice tone="warning">
            We couldn't work out the fee right now. {error instanceof Error ? error.message : ""}{" "}
            <button type="button" className="font-medium text-[#3a47c2] hover:underline" onClick={() => refetch()}>Try again</button>
          </Notice>
        ) : fee ? <MoneyRows rows={rows} /> : <MoneySkeleton />}
      </DialogSection>
      {notice && preview && (
        <DialogSection>
          {notice === "grace" && (
            <Notice tone="info">
              {name} approved this less than 6 hours ago, so you can cancel for free.
              {preview.grace_deadline && ` Free cancellation ends ${fmtWhen(preview.grace_deadline)}.`}
            </Notice>
          )}
          {notice === "far" && (
            <Notice tone="info">
              There's no fee because you're cancelling more than 3 days before the start date. {name} gets the slots back for other advertisers.
            </Notice>
          )}
          {notice === "close" && (
            <Notice tone="warning">
              The fee goes up the closer you cancel to the start date.
              {!fromOffer && ` The time ${name} took to review your request isn't counted against you.`}
            </Notice>
          )}
          {notice === "playing" && (
            <Notice tone="warning">
              Plays that already ran stay spent. Your ad stops playing on {name}'s screen as soon as you cancel.
            </Notice>
          )}
        </DialogSection>
      )}
    </DecisionDialog>
  );
}
