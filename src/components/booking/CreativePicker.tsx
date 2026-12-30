import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Film, ImageIcon, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import {
  CREATIVE_TYPES,
  SPOT_SECONDS,
  campaignAssetLabel,
  campaignAssetMeta,
  creativeError,
  isVideoFile,
  measureVideoDuration,
  spotsFor,
  togglePoolCreative,
  type CampaignAsset,
  type Creative,
} from "@/lib/creative";

export type { Creative };

const fmtSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Lets the advertiser pick an existing ad from the selected campaign's pool
 * or upload a fresh file (measuring video length so pricing can be computed up front).
 */
export function CreativePicker({ id, campaignId, value, onChange, error }: {
  id: string;
  campaignId?: number;
  value: Creative | null;
  onChange: (creative: Creative | null) => void;
  /** Shown when the form needs a creative and none is picked. */
  error?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [pickError, setPickError] = useState("");

  const { data: poolAssets = [], isError: poolLoadError } = useQuery<CampaignAsset[]>({
    queryKey: ["campaign-assets", campaignId],
    queryFn: () => api.get<CampaignAsset[]>(`/api/campaigns/${campaignId}/assets`),
    enabled: !!campaignId,
    // Refresh before signed URLs expire (1 hour TTL).
    staleTime: 45 * 60 * 1000,
    refetchInterval: 45 * 60 * 1000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    setPickError("");
  }, [campaignId]);

  const clearSelection = () => {
    setPickError("");
    onChange(null);
  };

  const pickFile = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    const problem = creativeError(file);
    if (problem) { setPickError(problem); return; }
    setPickError("");
    if (!isVideoFile(file)) { onChange({ kind: "upload", file, seconds: SPOT_SECONDS, video: false }); return; }
    setReading(true);
    try {
      onChange({ kind: "upload", file, seconds: await measureVideoDuration(file), video: true });
    } catch (e) {
      setPickError(e instanceof Error ? e.message : "We couldn't read that video.");
    } finally {
      setReading(false);
    }
  };

  const togglePoolAsset = (asset: CampaignAsset) => {
    setPickError("");
    onChange(togglePoolCreative(value, asset));
  };

  const shownError = pickError || error;
  const spots = value ? spotsFor(value.seconds) : 1;
  const uploaded = value?.kind === "upload" ? value : null;

  return (
    <div className="space-y-2.5">
      <input ref={inputRef} id={id} type="file" accept={CREATIVE_TYPES} className="sr-only"
        onChange={e => pickFile(e.target.files?.[0])} />

      {poolLoadError && (
        <p className="text-xs text-muted-foreground">Couldn't load saved campaign ads. You can still upload a new file below.</p>
      )}

      {poolAssets.length > 0 && (
        <div className="space-y-1.5" role="group" aria-label="Existing campaign ads">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">Reuse a campaign ad</p>
            {value?.kind === "pool" && (
              <button type="button" disabled={reading} onClick={clearSelection} className="text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50">
                Clear
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {poolAssets.map(asset => {
              const selected = value?.kind === "pool" && value.asset.id === asset.id;
              const meta = campaignAssetMeta(asset);
              return (
                <button
                  key={asset.id}
                  type="button"
                  disabled={reading}
                  aria-pressed={selected}
                  onClick={() => togglePoolAsset(asset)}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                    selected ? "border-[#3a47c2] bg-[#f8faff]" : "border-border hover:bg-muted/40"
                  }`}>
                  {asset.signed_url && !meta.video ? (
                    <img src={asset.signed_url} alt="" className="size-10 shrink-0 rounded-lg object-cover bg-muted" />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                      {meta.video ? <Film className="size-4" aria-hidden="true" /> : <ImageIcon className="size-4" aria-hidden="true" />}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{campaignAssetLabel(asset)}</p>
                    <p className="text-xs text-muted-foreground">
                      {meta.video
                        ? `Video · ${meta.seconds}s · ${meta.spots} spot${meta.spots === 1 ? "" : "s"}`
                        : `Image · ${SPOT_SECONDS}s`}
                    </p>
                  </div>
                  {selected && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#3a47c2] text-white">
                      <Check className="size-3" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {uploaded ? (
        <div className="flex items-center gap-3 rounded-xl border border-[#3a47c2] bg-[#f8faff] p-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
            {uploaded.video ? <Film className="size-4" aria-hidden="true" /> : <ImageIcon className="size-4" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{uploaded.file.name}</p>
            <p className="text-xs text-muted-foreground">
              {uploaded.video
                ? `Video · ${uploaded.seconds} sec · ${spots} spot${spots === 1 ? "" : "s"} per play`
                : `Image · shows for ${SPOT_SECONDS} sec per play`} · {fmtSize(uploaded.file.size)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" disabled={reading} onClick={() => inputRef.current?.click()}>
              {reading ? "Reading…" : "Change"}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={reading} onClick={clearSelection}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={reading} onClick={() => inputRef.current?.click()}
          className={`flex w-full flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-4 text-center transition-colors hover:bg-muted/50 disabled:cursor-wait ${
            shownError ? "border-red-400" : "border-[#d7dce3]"
          }`}>
          <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-medium">
            {reading ? "Reading your video…" : poolAssets.length > 0 ? "Or upload a new ad" : "Choose your ad"}
          </span>
          <span className="text-xs text-muted-foreground">JPEG, PNG, WebP, GIF, MP4 or MOV · up to 100 MB</span>
          <span className="text-xs text-muted-foreground">Ads play without sound. Use captions.</span>
        </button>
      )}
      {shownError
        ? <p className="text-xs text-red-500">{shownError}</p>
        : value?.video && spots > 1 && (
          <p className="text-xs text-muted-foreground">
            Slots are sold in {SPOT_SECONDS}-second spots, so each play of this video uses {spots}.
          </p>
        )}
    </div>
  );
}
