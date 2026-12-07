// The centred one-decision dialog the cancel, pause and release boards use (8b, 8c): 480 wide,
// title with a close button, sections without dividers, Back on the left and the action on the right.

import { Fragment, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function DecisionDialog({ open, onOpenChange, title, children, footer }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(26,29,37,0.4)]" />
        <DialogPrimitive.Content aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-white text-[#1a1d25] shadow-[0_8px_24px_rgba(26,29,37,0.16)]">
          <div className="flex items-center justify-between gap-2 pb-2 pl-6 pr-4 pt-5">
            <DialogPrimitive.Title className="m-0 text-xl font-semibold leading-7 tracking-[-0.01em]">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#4a4d56] hover:bg-[#f8faff]">
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
          <div className="flex items-center justify-between gap-2 px-6 py-4">{footer}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** A block of the dialog body, with an optional small heading. */
export function DialogSection({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 px-6 py-4", className)}>
      {title && <h3 className="m-0 text-base font-semibold leading-6">{title}</h3>}
      {children}
    </div>
  );
}

/** The bold line saying what's affected, with the detail under it. */
export function Subject({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium leading-5">{name}</span>
      <span className="text-sm leading-5 text-[#656972]">{detail}</span>
    </div>
  );
}

/** "What happens": one line per consequence, each with its icon. */
export function SayList({ items }: { items: { icon: LucideIcon; text: ReactNode }[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {items.map(({ icon: Icon, text }, i) => (
        <li key={i} className="grid grid-cols-[20px_minmax(0,1fr)] gap-3 text-sm leading-5">
          <Icon aria-hidden className="h-5 w-5 text-[#656972]" />
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

/** "What you get back": label and amount rows, the last one is the total. */
export function MoneyRows({ rows }: { rows: [string, string][] }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 text-sm leading-5 text-[#4a4d56]">
      {rows.map(([k, v], i) => {
        const last = i === rows.length - 1;
        return (
          <Fragment key={k}>
            <span className={cn(last && "text-base font-semibold leading-6 text-[#1a1d25]")}>{k}</span>
            <span className={cn("text-right tabular-nums text-[#1a1d25]", last && "text-base font-semibold leading-6")}>{v}</span>
          </Fragment>
        );
      })}
    </div>
  );
}

/** The small banner under the numbers. */
export function Notice({ tone, children }: { tone: "info" | "warning"; children: ReactNode }) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div role="status" className={cn("grid grid-cols-[16px_minmax(0,1fr)] items-start gap-2 rounded-lg p-3", tone === "warning" ? "bg-[#fef4e8]" : "bg-[#f1f2f7]")}>
      <Icon aria-hidden className={cn("mt-px h-4 w-4", tone === "warning" ? "text-[#7c5003]" : "text-[#4a4d56]")} />
      <p className="m-0 text-xs leading-4 text-[#1a1d25]">{children}</p>
    </div>
  );
}

/** Rows of grey placeholder while a preview loads. */
export function MoneySkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      {[0, 1, 2].map(i => <i key={i} className="block h-5 rounded bg-[#f1f2f7]" />)}
    </div>
  );
}
