import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Film, ImageIcon, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CampaignButton } from "./CampaignBits";
import { campaignToast } from "./campaignToast";
import type { Campaign } from "./campaignData";
import { api } from "@/lib/api";
import {
  CREATIVE_TYPES,
  SPOT_SECONDS,
  campaignAssetLabel,
  campaignAssetMeta,
  creativeError,
  type CampaignAsset,
} from "@/lib/creative";

/** Reusable creative library for one campaign: list, preview, upload, and delete ads. */
export function CampaignAssetsSection({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CampaignAsset | null>(null);

  const canModify = campaign.status !== "completed" && campaign.status !== "archived";

  const { data: assets = [], isLoading, isError } = useQuery<CampaignAsset[]>({
    queryKey: ["campaign-assets", campaign.id],
    queryFn: () => api.get<CampaignAsset[]>(`/api/campaigns/${campaign.id}/assets`),
    // Refresh before signed URLs expire (1 hour TTL).
    staleTime: 45 * 60 * 1000,
    refetchInterval: 45 * 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const handleUpload = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    const problem = creativeError(file);
    if (problem) { toast.error(problem); return; }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("asset", file);
      await api.postMultipart<CampaignAsset>(`/api/campaigns/${campaign.id}/assets`, form);
      await queryClient.invalidateQueries({ queryKey: ["campaign-assets", campaign.id] });
      campaignToast("Ad added to campaign");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload ad");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setDeletingId(target.id);
    try {
      await api.delete(`/api/campaigns/${campaign.id}/assets/${target.id}`);
      await queryClient.invalidateQueries({ queryKey: ["campaign-assets", campaign.id] });
      campaignToast("Ad removed from campaign");
      setPendingDelete(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove ad");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold leading-6 text-text-primary">Ads</h2>
        {canModify && (
          <CampaignButton disabled={uploading} onClick={() => inputRef.current?.click()}>
            <Upload aria-hidden="true" />
            {uploading ? "Uploading…" : "Upload ad"}
          </CampaignButton>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={CREATIVE_TYPES}
        className="sr-only"
        onChange={e => handleUpload(e.target.files?.[0])}
      />

      {isLoading ? (
        <p className="text-sm text-text-tertiary">Loading ads…</p>
      ) : isError ? (
        <p className="text-sm text-text-danger">Couldn't load your campaign ads. Try refreshing the page.</p>
      ) : assets.length === 0 ? (
        <div className="flex w-full flex-col items-center gap-3 rounded-xl border-[0.8px] border-border-default bg-white px-6 py-8 text-center">
          <div className="flex max-w-[420px] flex-col gap-1">
            <h3 className="text-sm font-semibold text-text-primary">{canModify ? "No ads uploaded yet" : "No ads"}</h3>
            <p className="text-sm leading-5 text-text-tertiary">
              {canModify
                ? "Upload an ad once here to reuse it when booking screens or accepting offers."
                : "No ads were saved to this campaign."}
            </p>
          </div>
          {canModify && (
            <CampaignButton disabled={uploading} onClick={() => inputRef.current?.click()}>
              <Upload aria-hidden="true" />
              {uploading ? "Uploading…" : "Upload ad"}
            </CampaignButton>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {assets.map(asset => {
            const meta = campaignAssetMeta(asset);
            const label = campaignAssetLabel(asset);
            return (
              <div
                key={asset.id}
                className="flex items-center gap-3 rounded-xl border-[0.8px] border-border-default bg-white p-3">
                {asset.signed_url && !meta.video ? (
                  <img src={asset.signed_url} alt={label} className="size-14 shrink-0 rounded-lg object-cover bg-surface-subtle" />
                ) : asset.signed_url && meta.video ? (
                  <video
                    src={asset.signed_url}
                    muted
                    preload="metadata"
                    className="size-14 shrink-0 rounded-lg object-cover bg-surface-subtle"
                  />
                ) : (
                  <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-surface-subtle text-text-tertiary">
                    {meta.video ? <Film className="size-5" aria-hidden="true" /> : <ImageIcon className="size-5" aria-hidden="true" />}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text-primary">{label}</p>
                  <p className="text-xs text-text-tertiary">
                    {meta.video
                      ? `Video · ${meta.seconds}s · ${meta.spots} spot${meta.spots === 1 ? "" : "s"}/play`
                      : `Image · ${SPOT_SECONDS}s/play`}
                  </p>
                </div>
                {canModify && (
                  <button
                    type="button"
                    aria-label={`Remove ${label}`}
                    disabled={deletingId === asset.id}
                    onClick={() => setPendingDelete(asset)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-text-tertiary transition-colors hover:bg-surface-subtle hover:text-text-danger disabled:opacity-50">
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!pendingDelete} onOpenChange={open => { if (!open && deletingId === null) setPendingDelete(null); }}>
        <AlertDialogContent className="max-w-[440px] gap-2 rounded-xl p-6">
          <AlertDialogHeader className="space-y-2 text-left">
            <AlertDialogTitle className="text-xl font-semibold leading-7 text-text-primary">
              Remove {pendingDelete ? campaignAssetLabel(pendingDelete) : "this ad"}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-5 text-text-secondary">
              Any existing bookings already using it keep running untouched, and you can re-upload it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex justify-end gap-2 pt-8">
            <CampaignButton size="md" disabled={deletingId !== null} onClick={() => setPendingDelete(null)}>Cancel</CampaignButton>
            <CampaignButton size="md" variant="danger" disabled={deletingId !== null} onClick={handleDelete}>
              {deletingId !== null ? "Removing…" : "Remove ad"}
            </CampaignButton>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
