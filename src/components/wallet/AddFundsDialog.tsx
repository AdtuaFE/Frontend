import { useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, LoaderCircle, X } from "lucide-react";
import { api } from "@/lib/api";
import { campaignToast } from "@/components/campaigns/campaignToast";
import { cn } from "./walletStyles";
import { Banner, IconButton, WalletButton } from "./WalletBits";
import { isWholeCents } from "@/lib/money";
import { fmtAvailable, fmtUsd, type Wallet } from "./walletData";

const PRESETS = [100, 250, 500, 1000];

type Step = "form" | "processing" | "done";

/**
 * Add funds, 480 wide over a scrim. POST /api/wallet/topup is simulated on the backend (no card
 * is charged), so this shows no payment method and makes no claim about who processes it.
 */
export function AddFundsDialog({ open, onOpenChange, available, mask }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Current available balance, for the "after this" line. */
  available: number;
  mask: (s: string) => string;
}) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [text, setText] = useState("");
  const [step, setStep] = useState<Step>("form");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ amount: number; available: number; at: Date } | null>(null);

  useEffect(() => {
    if (open) { setText(""); setStep("form"); setError(""); setResult(null); }
  }, [open]);

  const amount = Number(text);
  const valid = text.trim() !== "" && Number.isFinite(amount) && amount > 0 && isWholeCents(text);
  const busy = step === "processing";

  const submit = async () => {
    if (!valid) { setError("Enter an amount above $0, with up to two decimals."); return; }
    setError("");
    setStep("processing");
    try {
      const wallet = await api.post<Wallet>("/api/wallet/topup", { amount });
      setResult({ amount, available: Number(wallet.available), at: new Date() });
      setStep("done");
      await queryClient.invalidateQueries({ queryKey: ["wallet"] });
      await queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add funds. Try again.");
      setStep("form");
    }
  };

  const finish = () => {
    if (result) campaignToast(`${fmtUsd(result.amount)} added to your balance`);
    onOpenChange(false);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={o => {
      if (busy) return;
      if (o) onOpenChange(true);
      else if (step === "done") finish();
      else onOpenChange(false);
    }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ds-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={e => { e.preventDefault(); document.getElementById(inputId)?.focus(); }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-auto rounded-ds-lg bg-ds-surface-page p-6 text-ds-text-primary shadow-ds-popover outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <div className="flex items-start justify-between gap-4">
            <DialogPrimitive.Title className="m-0 text-ds-heading-md">{step === "done" ? "Funds added" : "Add funds"}</DialogPrimitive.Title>
            <IconButton size="sm" icon={X} label="Close" tooltip={false} disabled={busy} className="-mr-2 -mt-1 disabled:text-ds-text-disabled"
              onClick={() => (step === "done" ? finish() : onOpenChange(false))} />
          </div>

          {step === "done" && result ? (
            <>
              <div className="flex flex-col items-center gap-2 py-2 text-center">
                <span className="grid size-12 place-items-center rounded-ds-full bg-ds-surface-success text-ds-text-success">
                  <Check className="size-6" aria-hidden="true" />
                </span>
                <b className="text-ds-heading-md tabular-nums">{fmtUsd(result.amount)} added</b>
                <p className="m-0 text-ds-body-md text-ds-text-secondary">Your new available balance is {mask(fmtAvailable(result.available))}.</p>
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-ds-body-md tabular-nums text-ds-text-secondary">
                <span>Date</span>
                <span className="text-right text-ds-text-primary">
                  {result.at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </span>
              </div>
              <div className="flex justify-end pt-2">
                <WalletButton variant="primary" onClick={finish}>Done</WalletButton>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-6">
                {error && <Banner tone="critical" compact>{error}</Banner>}
                <div>
                  <label htmlFor={inputId} className="mb-2 block text-ds-label-md text-ds-text-primary">Amount</label>
                  <div className={cn(
                    "flex h-12 items-center gap-1 rounded-ds-md border border-ds-border-input px-3 text-xl font-semibold leading-7",
                    "focus-within:border-ds-border-focus focus-within:shadow-[0_0_0_1px_theme(colors.ds.border-focus)]",
                    busy && "bg-ds-surface-subtle text-ds-text-secondary",
                  )}>
                    <span className="text-ds-text-tertiary">$</span>
                    <input
                      id={inputId}
                      inputMode="decimal"
                      autoComplete="off"
                      value={text}
                      disabled={busy}
                      aria-invalid={error !== "" || undefined}
                      onChange={e => { setText(e.target.value.replace(/[^\d.]/g, "")); setError(""); }}
                      onKeyDown={e => { if (e.key === "Enter") void submit(); }}
                      className="no-spinner min-w-0 flex-1 bg-transparent tabular-nums outline-none disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {PRESETS.map(p => {
                      const on = valid && amount === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={on}
                          disabled={busy && !on}
                          onClick={() => { setText(String(p)); setError(""); }}
                          className={cn(
                            "inline-flex h-7 items-center gap-1 rounded-ds-full border px-3 text-ds-body-sm tabular-nums transition-colors",
                            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus",
                            on ? "border-ds-border-brand bg-ds-surface-brand-subtle pl-2 text-ds-text-brand"
                              : "border-ds-border-strong bg-ds-surface-page text-ds-text-secondary hover:bg-ds-surface-subtle hover:text-ds-text-primary",
                            "disabled:cursor-not-allowed disabled:border-ds-border-default disabled:text-ds-text-disabled",
                          )}>
                          {on && <Check className="size-4" aria-hidden="true" />}
                          {fmtUsd(p).replace(/\.00$/, "")}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 rounded-ds-md bg-ds-surface-subtle p-4">
                  <span>
                    <b className="block text-ds-label-md">Available balance after this</b>
                    <small className="mt-1 block text-ds-body-sm text-ds-text-tertiary">Now {mask(fmtAvailable(available))}</small>
                  </span>
                  <em className="whitespace-nowrap not-italic text-ds-heading-md tabular-nums">{mask(fmtAvailable(available + (valid ? amount : 0)))}</em>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <WalletButton disabled={busy} onClick={() => onOpenChange(false)}>Cancel</WalletButton>
                <WalletButton variant="primary" lead={busy} aria-busy={busy} disabled={!valid && !busy}
                  onClick={() => { if (!busy) void submit(); }} className={cn(busy && "cursor-progress")}>
                  {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                  {busy ? "Adding funds" : "Add funds"}
                </WalletButton>
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
