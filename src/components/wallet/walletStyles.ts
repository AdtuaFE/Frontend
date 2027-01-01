import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import type { ComponentType } from "react";
import { ArrowDownLeft, ArrowUpRight, CircleHelp, Lock, Undo2, type LucideProps } from "lucide-react";
import type { TxKind } from "./walletData";

/** Icons the design gives each transaction type. */
export const KIND_ICON: Record<TxKind, ComponentType<LucideProps>> = {
  deposit: ArrowDownLeft,
  hold: Lock,
  returned: Undo2,
  booked: ArrowUpRight,
  other: CircleHelp,
};

/** The four budget-bar fills, shared with the campaign page. */
export const FILL = {
  spent: "bg-ds-budget-spent",
  booked: "bg-ds-budget-booked",
  hold: "bg-ds-budget-hold",
  left: "bg-ds-budget-left shadow-[inset_0_0_0_1px_theme(colors.ds.border-default)]",
} as const;

export const pct = (n: number, total: number) => `${total > 0 ? (n / total) * 100 : 0}%`;

/**
 * `cn` for the wallet: tailwind-merge doesn't know the design system's `text-ds-*` sizes, so the
 * shared `cn` reads them as colors and drops one when both appear. This teaches it the sizes.
 */
const twMergeDs = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["ds-stat-xl", "ds-stat-lg", "ds-heading-lg", "ds-heading-md", "ds-heading-sm", "ds-body-lg", "ds-body-md", "ds-label-md", "ds-body-sm", "ds-label-sm", "ds-caption"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMergeDs(clsx(inputs));
}

/** The design system's filter chip: white with a strong border, brand-tinted once a value is set. */
export const chipCn = (set: boolean) => cn(
  "inline-flex h-8 items-center gap-1 rounded-ds-full border pl-4 pr-2 text-ds-body-md transition-colors",
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus",
  set
    ? "border-ds-border-brand bg-ds-surface-brand-subtle text-ds-text-brand"
    : "border-ds-border-strong bg-ds-surface-page text-ds-text-secondary hover:bg-ds-surface-subtle hover:text-ds-text-primary",
);

export const menuCn = "min-w-[220px] rounded-ds-md border-ds-border-default shadow-ds-popover";
export const itemCn = "gap-2 text-sm leading-5 text-ds-text-primary";
