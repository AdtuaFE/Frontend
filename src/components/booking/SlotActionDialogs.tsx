// Board 8c: Pause ads and Release slot, opened from a time slot's menu on a scheduled or playing
// booking. The UI says "Pause ads", never "Hold": "On hold" already means money waiting on an answer.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, CirclePause, CirclePlay, CreditCard, Lock } from "lucide-react";
import { toast } from "sonner";
import { fmtPrice } from "@/components/browse/browseData";
import { Btn } from "@/components/browse/primitives";
import { daysIn, fmtDay, isoOf } from "./bookingFlow";
import { DecisionDialog, DialogSection, MoneyRows, MoneySkeleton, Notice, SayList, Subject } from "./DecisionDialog";
import {
  PAUSABLE, RELEASABLE, feeBreakdown, fetchGroupReleasePreview, isConflict, joinNames, minus, pauseSlot, previewWentStale,
  runOnRows,
} from "./slotActions";

/** One time slot on the booking: its weekday rows folded together, as the booking table shows it. */
export type TimeSlotGroup = {
  label: string;
  /** "Mon to Fri, 11 AM to 2 PM UTC" */
  schedule: string;
  days: number[];
  /** What this time slot costs a day, across its plays. */
  dayPrice: number;
  rows: { slot_id: number; status: string; reserved_price: number | string }[];
};

const ids = (g: TimeSlotGroup, ok: Set<string>) => g.rows.filter(r => ok.has(r.status)).map(r => r.slot_id);

export function PauseAdsDialog({ open, onOpenChange, bookingId, screenTitle, group, endDate, onDone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId: number;
  screenTitle: string;
  group: TimeSlotGroup;
  endDate: string;
  onDone: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    const slotIds = ids(group, PAUSABLE);
    setBusy(true);
    const { done, error } = await runOnRows(slotIds, id => pauseSlot(bookingId, id, "hold"));
    await onDone();
    setBusy(false);
    if (error) {
      toast.error(done ? `Paused ${done} of ${slotIds.length} days of ${group.label}. ${error}` : error);
      return;
    }
    toast.success(`Ads paused on ${group.label}`);
    onOpenChange(false);
  };

  return (
    <DecisionDialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }} title={`Pause ads on ${group.label}?`}
      footer={<>
        <Btn disabled={busy} onClick={() => onOpenChange(false)}>Back</Btn>
        <Btn variant="primary" disabled={busy} onClick={confirm}>{busy ? "Pausing…" : "Pause ads"}</Btn>
      </>}>
      <DialogSection>
        <Subject name={screenTitle} detail={`${group.label}, ${group.schedule}. Booked until ${fmtDay(endDate.slice(0, 10))}.`} />
      </DialogSection>
      <DialogSection title="What happens">
        <SayList items={[
          { icon: CirclePause, text: "Your ad stops playing in this time slot from the next play." },
          { icon: Lock, text: "The slot stays reserved for you. Nobody else can book it." },
          { icon: CreditCard, text: `You keep paying ${fmtPrice(group.dayPrice)} a day while ads are paused.` },
          { icon: CirclePlay, text: "Resume any time before the booking ends." },
        ]} />
      </DialogSection>
      <DialogSection>
        <Notice tone="info">Don't need the slot anymore? Release it instead so you stop paying for it.</Notice>
      </DialogSection>
    </DecisionDialog>
  );
}

export function ReleaseSlotDialog({ open, onOpenChange, bookingId, screenTitle, group, startDate, endDate, others, started, onDone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId: number;
  screenTitle: string;
  group: TimeSlotGroup;
  startDate: string;
  endDate: string;
  /** The booking's other time slots that stay booked. None means this release ends the booking. */
  others: string[];
  started: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const slotIds = ids(group, RELEASABLE);
  const { data, isError, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["release-preview", bookingId, slotIds.join(",")],
    queryFn: () => fetchGroupReleasePreview(bookingId, slotIds),
    enabled: open && slotIds.length > 0,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: open ? 60_000 : false,
  });
  const preview = data?.total;

  const today = isoOf(new Date());
  const from = today > startDate.slice(0, 10) ? today : startDate.slice(0, 10);
  const daysLeft = daysIn(from, endDate.slice(0, 10), group.days);
  const fee = preview ? feeBreakdown(preview, preview.advertiser_refund + preview.broadcaster_credit) : null;

  const rows: [string, string][] = fee ? [
    ["Left on this time slot", fmtPrice(fee.left)],
    fee.fee > 0 ? [`Cancellation fee, ${fee.feePct}%`, minus(fmtPrice(fee.fee))] : ["Cancellation fee", fmtPrice(0)],
    ["Back to your balance", fmtPrice(fee.refund)],
  ] : [];

  const confirm = async () => {
    if (!preview) return;
    if (previewWentStale(preview, dataUpdatedAt)) {
      await refetch();
      toast.info("Free cancellation just ended. Check the new amount before you release this time slot.");
      return;
    }
    setBusy(true);
    // Each row sends the fee its own preview showed, so the backend refuses (409) rather than charge more.
    const { done, error: failed, failure } = await runOnRows(slotIds, id =>
      pauseSlot(bookingId, id, "release", data?.perRow[id]?.broadcaster_credit));
    await onDone();
    setBusy(false);
    if (failed) {
      const message = done ? `Released ${done} of ${slotIds.length} days of ${group.label}. ${failed}` : failed;
      if (isConflict(failure)) {
        // Nothing more was released. Show the new numbers and let them decide again.
        await refetch();
        toast.info(message);
      } else {
        toast.error(message);
      }
      return;
    }
    toast.success(others.length ? `${group.label} released` : `${group.label} released and the booking is closed`);
    onOpenChange(false);
  };

  return (
    <DecisionDialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }} title={`Release ${group.label}?`}
      footer={<>
        <Btn disabled={busy} onClick={() => onOpenChange(false)}>Back</Btn>
        <Btn variant="danger" disabled={busy || !preview} onClick={confirm}>{busy ? "Releasing…" : "Release slot"}</Btn>
      </>}>
      <DialogSection>
        <Subject name={screenTitle}
          detail={`${group.label}, ${group.schedule}. ${daysLeft} day${daysLeft === 1 ? "" : "s"} left.`} />
      </DialogSection>
      <DialogSection title="What happens">
        <SayList items={[
          { icon: CirclePause, text: "Your ad stops playing in this time slot." },
          { icon: CalendarPlus, text: "The slot opens up right away for other advertisers. You can't get it back." },
          { icon: CreditCard, text: "Your refund follows the cancellation policy." },
        ]} />
      </DialogSection>
      <DialogSection title="What you get back" className="border-t border-[#f1f2f7]">
        {isError ? (
          <Notice tone="warning">
            We couldn't work out the fee right now. {error instanceof Error ? error.message : ""}{" "}
            <button type="button" className="font-medium text-[#3a47c2] hover:underline" onClick={() => refetch()}>Try again</button>
          </Notice>
        ) : fee ? <MoneyRows rows={rows} /> : <MoneySkeleton />}
      </DialogSection>
      <DialogSection>
        <Notice tone="info">
          {others.length
            ? `${joinNames(others)} ${others.length === 1 ? (started ? "keeps playing" : "stays booked") : (started ? "keep playing" : "stay booked")}. Plays that already ran stay spent.`
            : "This is the booking's last time slot, so releasing it closes the booking. Plays that already ran stay spent."}
        </Notice>
      </DialogSection>
    </DecisionDialog>
  );
}
