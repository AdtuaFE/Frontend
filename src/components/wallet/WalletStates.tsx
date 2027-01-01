import { CircleCheck, Plus, Send, Wallet as WalletIcon } from "lucide-react";
import firstVisitArt from "@/assets/wallet/first-visit.png";
import { Card, Skeleton, WalletButton } from "./WalletBits";

const STEPS = [
  { icon: WalletIcon, title: "Add funds", text: "The money is ready to use right away." },
  { icon: Send, title: "Send requests", text: "The amount is held while the broadcaster decides. They have 48 hours to answer." },
  { icon: CircleCheck, title: "Pay when accepted", text: "Accepted requests are paid as your ads play. The rest goes back to your balance." },
];

/** Before the advertiser has ever added money: the dashboard empty-state layout. */
export function FirstVisit({ onAdd }: { onAdd: () => void }) {
  return (
    <section aria-labelledby="wallet-first-visit" className="flex min-h-full flex-col items-center justify-center px-0 py-8 text-center">
      <h1 id="wallet-first-visit" className="m-0 max-w-[720px] text-balance text-ds-stat-lg text-ds-text-secondary">
        Add funds once, book screens anytime
      </h1>
      <img src={firstVisitArt} alt="" className="mt-4 block size-60" />
      <ol className="m-0 mt-10 flex list-none flex-wrap justify-center gap-4 p-0 text-left">
        {STEPS.map((s, i) => (
          <li key={s.title} className="box-border flex w-56 flex-col items-start gap-4 rounded-ds-lg border border-ds-border-default bg-ds-surface-page p-5">
            <span className="grid size-10 place-items-center rounded-ds-md bg-ds-surface-subtle text-ds-text-brand">
              <s.icon className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col gap-3 self-stretch">
              <span className="text-ds-label-sm text-ds-text-tertiary">Step {i + 1}</span>
              <span className="flex flex-col gap-1">
                <b className="text-ds-heading-sm text-ds-text-secondary">{s.title}</b>
                <small className="text-ds-body-sm text-ds-text-tertiary">{s.text}</small>
              </span>
            </span>
          </li>
        ))}
      </ol>
      <WalletButton variant="primary" size="lg" lead className="mt-10" onClick={onAdd}>
        <Plus aria-hidden="true" />Add funds
      </WalletButton>
    </section>
  );
}

/** Skeletons in the shape of the balance card and the transactions table. */
export function WalletLoading() {
  const row = "grid grid-cols-[88px_minmax(0,1fr)_128px_128px] gap-4 border-b border-ds-border-subtle p-4 last:border-b-0";
  return (
    <div aria-busy="true" aria-label="Loading your wallet" className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6 p-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-[52px] w-60" />
          <Skeleton className="mt-3 h-3 w-full" />
        </div>
        <div className="grid grid-cols-1 gap-6 min-[761px]:grid-cols-2 min-[1100px]:grid-cols-4">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex flex-col gap-1">
              <Skeleton className="h-5 w-[72px]" />
              <Skeleton className="h-7 w-[120px]" />
              <Skeleton className="h-4 w-[200px] max-w-full" />
            </div>
          ))}
        </div>
      </Card>
      <div className="overflow-hidden rounded-ds-lg border border-ds-border-default">
        <div className="h-10 border-b border-ds-border-default bg-ds-surface-subtle" />
        {["60%", "48%", "56%", "40%"].map(w => (
          <div key={w} className={row}>
            <Skeleton className="h-5" />
            <Skeleton className="h-5" style={{ width: w }} />
            <Skeleton className="h-5" />
            <Skeleton className="h-5" />
          </div>
        ))}
      </div>
    </div>
  );
}
