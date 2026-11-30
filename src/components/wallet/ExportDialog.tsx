import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Download, X } from "lucide-react";
import { campaignToast } from "@/components/campaigns/campaignToast";
import { IconButton, WalletButton } from "./WalletBits";
import { EXPORT_COLUMNS, exportFileName } from "./walletData";

/** Hands the browser a file to save. Built here, so nothing is sent anywhere. */
function download(csv: string, name: string) {
  // The byte-order mark makes Excel read accented names (Café) as UTF-8.
  const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Export transactions, 480 wide over a scrim. Exports exactly the rows the current filters show. */
export function ExportDialog({ open, onOpenChange, count, dateLabel, buildCsv }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  dateLabel: string;
  buildCsv: () => string;
}) {
  const exportNow = () => {
    download(buildCsv(), exportFileName());
    onOpenChange(false);
    campaignToast(`${count} ${count === 1 ? "transaction" : "transactions"} exported`);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ds-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex w-[calc(100vw-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-ds-lg bg-ds-surface-page p-6 text-ds-text-primary shadow-ds-popover outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <div className="flex items-start justify-between gap-4">
            <DialogPrimitive.Title className="m-0 text-ds-heading-md">Export transactions</DialogPrimitive.Title>
            <IconButton size="sm" icon={X} label="Close" tooltip={false} className="-mr-2 -mt-1" onClick={() => onOpenChange(false)} />
          </div>
          <div className="flex flex-col gap-6">
            <p className="m-0 text-ds-body-md text-ds-text-secondary">
              {count} {count === 1 ? "transaction matches" : "transactions match"} your filters.
            </p>
            <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-ds-body-md text-ds-text-secondary">
              <span>Date range</span><span className="text-right text-ds-text-primary">{dateLabel}</span>
              <span>Format</span><span className="text-right text-ds-text-primary">CSV</span>
              <span>Columns</span><span className="text-right text-ds-text-primary">{EXPORT_COLUMNS.join(", ")}</span>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <WalletButton onClick={() => onOpenChange(false)}>Cancel</WalletButton>
            <WalletButton variant="primary" lead disabled={count === 0} onClick={exportNow}>
              <Download aria-hidden="true" />Export
            </WalletButton>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
