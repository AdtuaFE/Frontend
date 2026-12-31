// Small pieces the wallet screens share, styled from the Adtua Design System tokens
// (Button, IconButton, Banner, Tooltip, Skeleton and the raised-cents money display).

import { forwardRef, type ButtonHTMLAttributes, type ComponentType, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { CircleAlert, CircleCheck, CircleX, Clock, Info, TimerOff, TriangleAlert, Undo2, type LucideProps } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { StatusTone } from "@/components/booking/bookingStatus";
import { cn } from "./walletStyles";
import { TX_STATUS_LOOK, splitCents, type TxStatusKey } from "./walletData";

/* ---------- buttons ---------- */

type BtnVariant = "primary" | "secondary" | "tertiary" | "link";
type BtnSize = "sm" | "md" | "lg";

const BTN_VARIANT: Record<BtnVariant, string> = {
  primary:
    "bg-ds-action-primary text-ds-text-inverse hover:bg-ds-action-primary-hover active:bg-ds-action-primary-pressed disabled:bg-ds-action-primary-disabled",
  secondary:
    "border-ds-border-strong bg-ds-surface-page text-ds-text-primary hover:bg-ds-surface-subtle active:bg-ds-surface-muted disabled:border-ds-border-default disabled:bg-ds-surface-page disabled:text-ds-text-disabled",
  tertiary: "text-ds-text-brand hover:bg-ds-surface-brand-subtle active:bg-ds-surface-brand-muted disabled:text-ds-text-disabled",
  link: "!h-auto !p-0 border-0 text-ds-text-link hover:text-ds-text-link-hover hover:underline underline-offset-[3px]",
};

const BTN_SIZE: Record<BtnSize, string> = {
  sm: "h-8 gap-1 px-3 text-ds-label-sm [&_svg]:size-4",
  md: "h-10 gap-2 px-4 text-ds-label-md [&_svg]:size-4",
  lg: "h-12 gap-2 px-5 text-base font-medium leading-6 [&_svg]:size-5",
};

export const WalletButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: BtnSize;
  /** A leading icon tightens the left padding, as the design system's has-lead does. */
  lead?: boolean;
}>(({ variant = "secondary", size = "md", lead, className, type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-ds-md border border-transparent transition-colors",
      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus disabled:cursor-not-allowed [&_svg]:shrink-0",
      BTN_SIZE[size],
      lead && (size === "sm" ? "pl-2" : "pl-3"),
      BTN_VARIANT[variant],
      className,
    )}
    {...props}
  />
));
WalletButton.displayName = "WalletButton";

/** Ghost icon button. Every one gets a tooltip repeating its label, per the IconButton rule. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: "sm" | "md" | "xs";
  icon: ComponentType<LucideProps>;
  tooltip?: string | false;
}>(({ label, size = "md", icon: Icon, tooltip, className, type = "button", ...props }, ref) => {
  const btn = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-ds-md text-ds-text-secondary transition-colors hover:bg-ds-surface-subtle hover:text-ds-text-primary active:bg-ds-surface-muted",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus",
        "aria-pressed:bg-ds-surface-brand-subtle aria-pressed:text-ds-text-brand",
        size === "md" ? "size-10" : size === "sm" ? "size-8" : "size-6 text-ds-text-tertiary",
        className,
      )}
      {...props}>
      <Icon className={size === "md" ? "size-5" : "size-4"} aria-hidden="true" />
    </button>
  );
  if (tooltip === false) return btn;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <WalletTooltipContent>{tooltip ?? label}</WalletTooltipContent>
    </Tooltip>
  );
});
IconButton.displayName = "IconButton";

/* ---------- tooltips ---------- */

/** Light surface, 1px border, popover shadow, 8px radius, body-sm, 240 wide at most, 8px from the trigger. */
export function WalletTooltipContent({ children, align = "end", side = "bottom" }: {
  children: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
}) {
  return (
    <TooltipContent
      side={side}
      align={align}
      sideOffset={8}
      className="max-w-[240px] rounded-ds-md border-ds-border-default bg-ds-surface-page px-3 py-2 text-left text-xs font-normal leading-4 text-ds-text-primary shadow-ds-popover">
      {children}
    </TooltipContent>
  );
}

/** A label with a 12px info icon after it, opening on hover and keyboard focus. */
export function InfoLabel({ label, tip, align = "end", className }: {
  label: string;
  tip: string;
  align?: "start" | "center" | "end";
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {label}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`About ${label.toLowerCase()}`}
            className="relative inline-grid size-3 cursor-help place-items-center rounded-ds-full text-ds-icon-subtle before:absolute before:-inset-1.5 before:content-[''] hover:text-ds-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus">
            <Info className="size-3" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <WalletTooltipContent align={align}>{tip}</WalletTooltipContent>
      </Tooltip>
    </span>
  );
}

const STATUS_ICON: Record<TxStatusKey, ComponentType<LucideProps>> = {
  waiting: Clock,
  not_approved: TriangleAlert,
  expired: TimerOff,
  declined: CircleX,
  withdrawn: Undo2,
  completed: CircleCheck,
};

const TONE_CN: Record<StatusTone, string> = {
  warning: "bg-ds-surface-warning text-ds-text-warning",
  success: "bg-ds-surface-success text-ds-text-success",
  neutral: "bg-ds-surface-muted text-ds-text-secondary",
  brand: "bg-ds-surface-brand-subtle text-ds-text-brand",
  danger: "bg-ds-surface-danger text-ds-text-danger",
};

export function StatusChip({ status, tip }: { status: TxStatusKey; tip?: string }) {
  const { label, tone } = TX_STATUS_LOOK[status];
  const Icon = STATUS_ICON[status];
  const chip = (
    <span
      tabIndex={tip ? 0 : undefined}
      className={cn(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-ds-full px-2 text-ds-label-sm",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-border-focus",
        tip && "cursor-help",
        TONE_CN[tone],
      )}>
      <Icon className="size-3.5" aria-hidden="true" />{label}
    </span>
  );
  if (!tip) return chip;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <WalletTooltipContent align="start">{tip}</WalletTooltipContent>
    </Tooltip>
  );
}

/* ---------- money ---------- */

/** A display amount with raised cents. Never used inside tables. */
export function BigAmount({ text, className }: { text: string; className?: string }) {
  const [whole, cents] = splitCents(text);
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {whole}
      {cents && <span className="align-[0.45em] text-[max(12px,0.58em)] leading-none">{cents}</span>}
    </span>
  );
}

/* ---------- banners ---------- */

export function Banner({ tone, title, children, action, compact }: {
  tone: "warning" | "critical";
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  /** The smaller in-dialog banner (the design system's `section` banner). */
  compact?: boolean;
}) {
  const Icon = tone === "warning" ? TriangleAlert : CircleAlert;
  return (
    <div
      role={tone === "critical" ? "alert" : "status"}
      className={cn(
        "grid items-start text-ds-text-primary",
        compact ? "grid-cols-[16px_minmax(0,1fr)] items-center gap-2 rounded-ds-md p-3" : "grid-cols-[24px_minmax(0,1fr)] gap-3 rounded-ds-lg p-4",
        tone === "warning" ? "bg-ds-surface-warning" : "bg-ds-surface-danger",
      )}>
      <Icon
        aria-hidden="true"
        className={cn(compact ? "size-4" : "size-6 p-0.5", tone === "warning" ? "text-ds-text-warning" : "text-ds-text-danger")}
      />
      <div>
        {title && <h4 className="m-0 text-ds-heading-sm">{title}</h4>}
        <p className={cn("m-0", compact ? "text-ds-body-sm" : "text-ds-body-md", title && "mt-1")}>{children}</p>
        {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" style={style} className={cn("rounded-ds-sm bg-ds-surface-muted", className)} />;
}

/** Card frame: 1px default border, 12px radius, white. */
export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn("rounded-ds-lg border border-ds-border-default bg-ds-surface-page", className)} {...rest}>
      {children}
    </section>
  );
}
