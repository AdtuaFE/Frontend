import { useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import {
  ArrowLeft, Edit2, Trash2, Upload, Star, Plus, ImageIcon, Cpu, Pencil, X, ExternalLink, Power,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AppLayout } from "@/components/AppLayout";
import { api } from "@/lib/api";
import { fmt } from "@/lib/utils";
import { fmtPrice } from "@/components/browse/browseData";
import { WHOLE_CENTS_ERROR } from "@/lib/money";
import { toast } from "sonner";
import { EditSpaceModal } from "@/components/EditSpaceModal";
import { ScreenDetail } from "@/components/booking/ScreenDetail";
import { runOnRows } from "@/components/booking/slotActions";
import { ScreenPairingCode } from "@/components/ScreenPairingCode";
import { BuyScreensButton } from "@/components/BuyScreensButton";
import { BILLING_KEY, useBilling } from "@/lib/billing";
import {
  SCREEN_ALLOWANCE_KEY, isVisibleScreen, limitMessage, screenStatus, screensLeft, useScreenAllowance,
  type BroadcasterScreen,
} from "@/lib/screenAllowance";
import {
  SHORT_DAYS, buildSlotPatchPayload, groupSlotsByCard, isSlotEditFormComplete, slotPriceTooPrecise,
  toGroupEditForm, toSlotEditForm,
  type ScreenSlot as Slot, type SlotCard, type SlotEditForm, type SlotFieldVariance,
} from "@/lib/slots";

// ── Types ─────────────────────────────────────────────────────────────────────

type Space = {
  id: number;
  broadcaster_id: number;
  name: string;
  description: string | null;
  space_type: string;
  display_type: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  postal_code: string | null;
  address_line1: string | null;
  address_line2: string | null;
  geo_lat: number | null;
  geo_lng: number | null;
  width_px: number | null;
  height_px: number | null;
  size_label: string | null;
  cpm: number;
  est_daily_impressions: number | null;
  interests: string[] | null;
  is_active: boolean;
  created_at: string;
};

type SpaceImage = {
  id: number;
  space_id: number;
  url: string;
  mime_type: string;
  is_primary: boolean;
  created_at: string;
};

type Screen = {
  id: number;
  space_id: number;
  label: string;
  is_active: boolean;
  created_at: string;
};

type UsageBooking = {
  booking_id: number;
  daily_playbacks_allocated: number;
  used_today: number;
  remaining_today: number;
  pct_used: number;
};

type UsageSlot = {
  id: number;
  label: string;
  day_of_week: number;
  daily_capacity_playbacks: number;
  total_allocated_playbacks: number;
  total_used_playbacks: number;
  pct_capacity_sold: number;
  bookings?: UsageBooking[];
};

type SpaceUsage = {
  screen_id: number;
  date?: string;
  slots: UsageSlot[];
};

type Device = {
  device_id: string;
  screen_id: number | null;
  is_active: boolean;
  online: boolean;
  paired_at: string;
  last_seen: string | null;
};

type AdvertiserBooking = {
  id: number;
  campaign_id: number;
  space_id: number;
  status: string;
  start_date: string;
  end_date: string;
  total_price: number | null;
  booking_slots?: { slot_id: number; daily_playbacks_allocated: number }[];
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmtTime = (t: string) => t.slice(0, 5); // "HH:MM:SS" → "HH:MM"

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayName = (d: number) => DAY_NAMES[d] ?? `Day ${d}`;

function Field({ label, value }: { label: string; value?: string | number | null }) {
  if (value == null || value === "") return null;
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

const SpaceDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Image state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteSpaceOpen, setDeleteSpaceOpen] = useState(false);
  const [pendingDeleteImageId, setPendingDeleteImageId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imageActioning, setImageActioning] = useState<number | null>(null);
  const [deletingSpace, setDeletingSpace] = useState(false);

  // Slot edit / delete state
  const [editingTarget, setEditingTarget] = useState<
    | { type: "slot"; slotId: number }
    | { type: "group"; groupId: string }
    | null
  >(null);
  const EMPTY_SLOT_FORM: SlotEditForm = {
    start_time: "",
    end_time: "",
    est_impressions_per_playback: "",
    daily_capacity_playbacks: "",
    total_price: "",
  };
  const [slotEditForm, setSlotEditForm] = useState<SlotEditForm>(EMPTY_SLOT_FORM);
  const [slotEditInitial, setSlotEditInitial] = useState<SlotEditForm>(EMPTY_SLOT_FORM);
  const [slotEditVaries, setSlotEditVaries] = useState<SlotFieldVariance | null>(null);
  const [slotSaving, setSlotSaving] = useState(false);
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});
  const [pendingDeleteSlot, setPendingDeleteSlot] = useState<SlotCard | null>(null);
  const [deletingSlot, setDeletingSlot] = useState(false);

  // Device state
  const [pendingDeactivateId, setPendingDeactivateId] = useState<string | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  // Screen state
  const [pendingDeleteScreen, setPendingDeleteScreen] = useState<BroadcasterScreen | null>(null);
  const [deletingScreen, setDeletingScreen] = useState(false);
  const [defaultingScreenId, setDefaultingScreenId] = useState<number | null>(null);

  // ── Queries ────────────────────────────────────────────────────────────────

  const { data: space, isLoading, isError } = useQuery<Space>({
    queryKey: ["space", Number(id)],
    queryFn: () => api.get<Space>(`/api/spaces/${id}`),
    enabled: !!id,
  });

  const { data: images = [] } = useQuery<SpaceImage[]>({
    queryKey: ["space-images", Number(id)],
    queryFn: () => api.get<SpaceImage[]>(`/api/spaces/${id}/images`),
    enabled: !!id && !!space,
  });

  const isOwner = !!user && !!space && user.id === space.broadcaster_id;
  const isAdvertiser = user?.roles.includes("advertiser") ?? false;

  // Slots now live under screens: list screens, then fan out to each screen's slots.
  const { data: screens = [] } = useQuery<Screen[]>({
    queryKey: ["space-screens", Number(id)],
    queryFn: () => api.get<Screen[]>(`/api/spaces/${id}/screens`),
    enabled: !!id && !!space,
  });

  // The owner's view of screens includes ones that are off (over the plan's limit, inactive,
  // or space deactivated), which the public list above leaves out.
  const { data: screenAllowance } = useScreenAllowance(isOwner);
  const { data: billing } = useBilling(isOwner);
  const ownedScreens = (screenAllowance?.screens ?? [])
    .filter(s => s.space_id === Number(id) && isVisibleScreen(s));
  const visibleScreens = isOwner && screenAllowance ? ownedScreens : screens;
  const screensLeftOnPlan = screenAllowance ? screensLeft(screenAllowance) : 0;

  const slotQueries = useQueries({
    queries: visibleScreens.map(screen => ({
      queryKey: ["screen-slots", Number(id), screen.id],
      queryFn: () => api.get<Slot[]>(`/api/spaces/${id}/screens/${screen.id}/slots`),
      enabled: !!id && !!space,
    })),
  });
  const slots: Slot[] = slotQueries.flatMap(q => q.data ?? []);

  const usageQueries = useQueries({
    queries: screens.map(screen => ({
      queryKey: ["screen-usage", Number(id), screen.id],
      queryFn: () => api.get<SpaceUsage>(`/api/spaces/${id}/screens/${screen.id}/usage`),
      enabled: !!id && !!space && isOwner,
      refetchInterval: 60_000,
    })),
  });
  const usageSlots: UsageSlot[] = usageQueries.flatMap(q => q.data?.slots ?? []);

  const { data: devices = [] } = useQuery<Device[]>({
    queryKey: ["space-devices", Number(id)],
    queryFn: () => api.get<Device[]>(`/api/spaces/${id}/devices`),
    enabled: !!id && !!space && isOwner,
    // Keeps each device's Online/Offline badge current without a reload
    refetchInterval: 30_000,
  });

  const { data: myBookingsForSpace = [] } = useQuery<AdvertiserBooking[]>({
    queryKey: ["bookings-advertiser"],
    queryFn: () => api.get<AdvertiserBooking[]>("/api/bookings"),
    enabled: isAdvertiser && !isOwner && !!space,
    select: (all) => all.filter(b => b.space_id === space!.id),
  });

  const primaryImage = images.find(i => i.is_primary) ?? images[0] ?? null;

  // ── Handlers ───────────────────────────────────────────────────────────────

  const invalidateImages = () =>
    queryClient.invalidateQueries({ queryKey: ["space-images", Number(id)] });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !space) return;
    e.target.value = "";
    if (images.length >= 10) { toast.error("Maximum 10 images per space"); return; }
    const fd = new FormData();
    fd.append("image", file);
    setUploading(true);
    try {
      await api.postMultipart(`/api/spaces/${space.id}/images`, fd);
      await invalidateImages();
      toast.success("Photo uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSetPrimary = async (imageId: number) => {
    if (!space) return;
    setImageActioning(imageId);
    try {
      await api.patch(`/api/spaces/${space.id}/images/${imageId}/primary`);
      await invalidateImages();
      toast.success("Primary photo updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setImageActioning(null);
    }
  };

  const handleDeleteImage = async () => {
    if (!space || !pendingDeleteImageId) return;
    try {
      await api.delete(`/api/spaces/${space.id}/images/${pendingDeleteImageId}`);
      await invalidateImages();
      toast.success("Photo deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setPendingDeleteImageId(null);
    }
  };

  const handleDeleteSpace = async () => {
    if (!space) return;
    setDeletingSpace(true);
    try {
      await api.delete(`/api/spaces/${space.id}`);
      await queryClient.invalidateQueries({ queryKey: ["spaces-mine"] });
      toast.success("Space deleted");
      navigate("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
      setDeletingSpace(false);
    }
  };

  const startSlotEdit = (
    target: { type: "slot"; slotId: number } | { type: "group"; groupId: string },
    initial: SlotEditForm,
    varies: SlotFieldVariance | null = null,
  ) => {
    setEditingTarget(target);
    setSlotEditForm(initial);
    setSlotEditInitial(initial);
    setSlotEditVaries(varies);
  };

  const handleSlotSave = async (screenId: number) => {
    if (!space || !editingTarget || !isSlotEditFormComplete(slotEditForm, slotEditVaries ?? undefined)) {
      return;
    }
    const payload = buildSlotPatchPayload(slotEditForm, slotEditInitial);
    if (Object.keys(payload).length === 0) {
      setEditingTarget(null);
      return;
    }
    setSlotSaving(true);
    try {
      const path =
        editingTarget.type === "group"
          ? `/api/spaces/${space.id}/screens/${screenId}/slots/batch/${editingTarget.groupId}`
          : `/api/spaces/${space.id}/screens/${screenId}/slots/${editingTarget.slotId}`;
      await api.patch(path, payload);
      await queryClient.invalidateQueries({ queryKey: ["screen-slots", space.id, screenId] });
      setEditingTarget(null);
      toast.success(editingTarget.type === "group" ? "Slot group updated" : "Slot updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSlotSaving(false);
    }
  };

  const handleSlotDelete = async () => {
    if (!space || !pendingDeleteSlot) return;
    const card = pendingDeleteSlot;
    const screenId = card.slots[0].screen_id;
    setDeletingSlot(true);
    try {
      const base = `/api/spaces/${space.id}/screens/${screenId}/slots`;
      if (card.groupId) {
        await api.delete(`${base}/batch/${card.groupId}`);
      } else {
        // Older slots have no group to delete at once, so their days go one by one.
        const { done, failure } = await runOnRows(card.slots.map(s => s.id), slotId => api.delete(`${base}/${slotId}`));
        if (failure) {
          await queryClient.invalidateQueries({ queryKey: ["screen-slots", space.id, screenId] });
          const reason = failure instanceof Error ? failure.message : "Delete failed";
          throw new Error(done ? `Deleted ${done} of ${card.slots.length} days. ${reason}` : reason);
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["screen-slots", space.id, screenId] });
      toast.success(card.slots.length > 1 ? "Slot group deleted" : "Slot deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingSlot(false);
      setPendingDeleteSlot(null);
    }
  };

  const refreshScreens = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["space-screens", Number(id)] }),
    queryClient.invalidateQueries({ queryKey: SCREEN_ALLOWANCE_KEY }),
    queryClient.invalidateQueries({ queryKey: ["space-devices", Number(id)] }),
    queryClient.invalidateQueries({ queryKey: BILLING_KEY }),
  ]);

  const handleDeleteScreen = async () => {
    if (!space || !pendingDeleteScreen) return;
    setDeletingScreen(true);
    try {
      await api.delete(`/api/spaces/${space.id}/screens/${pendingDeleteScreen.id}`);
      await refreshScreens();
      toast.success(`${pendingDeleteScreen.label} deleted`);
    } catch (err) {
      toast.error("Couldn't delete the screen", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingScreen(false);
      setPendingDeleteScreen(null);
    }
  };

  const [togglingScreenId, setTogglingScreenId] = useState<number | null>(null);

  const handleToggleScreenActive = async (screen: BroadcasterScreen, active: boolean) => {
    if (!space) return;
    setTogglingScreenId(screen.id);
    try {
      await api.patch(`/api/spaces/${space.id}/screens/${screen.id}`, { is_active: active });
      await refreshScreens();
      toast.success(`${screen.label} ${active ? "activated" : "deactivated"}`);
    } catch (err) {
      toast.error(`Couldn't ${active ? "activate" : "deactivate"} ${screen.label}`, {
        description: err instanceof Error ? err.message : undefined,
        duration: 8000,
      });
    } finally {
      setTogglingScreenId(null);
    }
  };

  const handleMakeDefault = async (screen: BroadcasterScreen) => {
    setDefaultingScreenId(screen.id);
    try {
      await api.put("/api/broadcaster/default-screen", { screen_id: screen.id });
      await refreshScreens();
      toast.success(`${screen.label} is now your default screen`);
    } catch (err) {
      toast.error("Couldn't change the default screen", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDefaultingScreenId(null);
    }
  };

  const handleDeactivateDevice = async () => {
    if (!space || !pendingDeactivateId) return;
    setDeactivating(true);
    try {
      await api.delete(`/api/player/${pendingDeactivateId}`);
      await queryClient.invalidateQueries({ queryKey: ["space-devices", space.id] });
      toast.success("Device deactivated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deactivation failed");
    } finally {
      setDeactivating(false);
      setPendingDeactivateId(null);
    }
  };

  // ── Loading / error states ─────────────────────────────────────────────────

  if (isLoading) {
    return (
      <AppLayout activeNav="browse">
        <div className="flex items-center justify-center py-40 text-muted-foreground">Loading…</div>
      </AppLayout>
    );
  }

  if (isError || !space) {
    return (
      <AppLayout activeNav="browse">
        <div className="max-w-4xl mx-auto">
          <button onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <p className="text-muted-foreground">Space not found.</p>
        </div>
      </AppLayout>
    );
  }

  // Someone else's space shows the booking flow's screen detail; the owner keeps the manage view.
  if (!isOwner) {
    const sorted = [...images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
    return <ScreenDetail space={space} images={sorted.map(i => i.url)} />;
  }

  const address = [
    space.address_line1, space.address_line2, space.city,
    space.region, space.postal_code, space.country,
  ].filter(Boolean).join(", ");

  const dimensions = space.width_px && space.height_px
    ? `${space.width_px} × ${space.height_px} px${space.size_label ? ` (${space.size_label})` : ""}`
    : space.size_label ?? null;

  const hasUsageData = usageSlots.some(s => s.total_allocated_playbacks > 0);

  return (
    <AppLayout activeNav={isOwner ? "spaces" : "browse"}>
      <div className="max-w-4xl mx-auto space-y-8">
        <button onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        {/* Hero image */}
        <div className="aspect-[21/9] rounded-2xl overflow-hidden bg-muted">
          {primaryImage ? (
            <img src={primaryImage.url} alt={space.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <ImageIcon className="h-12 w-12" />
              <span className="text-sm">No photos yet</span>
            </div>
          )}
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl font-bold">{space.name}</h1>
              <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                space.is_active ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"
              }`}>
                {space.is_active ? "Active" : "Inactive"}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {[fmt(space.space_type), space.city, space.region, space.country].filter(Boolean).join(" · ")}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOwner && (
              <>
                <Button size="sm" variant="outline" onClick={() => setEditOpen(true)} className="gap-1.5">
                  <Edit2 className="h-4 w-4" /> Edit
                </Button>
                <Button size="sm" variant="outline"
                  className="gap-1.5 text-red-600 hover:text-red-700 hover:border-red-300"
                  onClick={() => setDeleteSpaceOpen(true)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </>
            )}
          </div>
        </div>

        {/* ── Advertiser: my bookings at this space ───────────────────────────── */}
        {isAdvertiser && !isOwner && myBookingsForSpace.length > 0 && (() => {
          const STATUS_COLORS: Record<string, string> = {
            pending:   "bg-yellow-100 text-yellow-700",
            accepted:  "bg-green-100 text-green-700",
            rejected:  "bg-red-100 text-red-700",
            cancelled: "bg-muted text-muted-foreground",
            completed: "bg-blue-100 text-blue-700",
          };
          const hasActive = myBookingsForSpace.some(b => b.status === "accepted");
          return (
            <div className="space-y-3">
              {hasActive && (
                <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-green-500 shrink-0" />
                  <p className="text-sm font-medium text-green-800">
                    Your ads are currently running at this space.
                  </p>
                </div>
              )}
              <h2 className="text-lg font-semibold">Your bookings here</h2>
              <div className="space-y-2">
                {myBookingsForSpace.map(b => (
                  <div key={b.id}
                    className="rounded-xl border bg-card p-4 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">Booking #{b.id}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_COLORS[b.status] ?? "bg-muted text-muted-foreground"}`}>
                          {b.status}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {b.start_date} – {b.end_date}
                        {b.total_price != null && ` · ${fmtPrice(b.total_price)}`}
                      </p>
                      {b.booking_slots && b.booking_slots.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {b.booking_slots.map(bs => {
                            const label = slots.find(s => s.id === bs.slot_id)?.label ?? `Slot #${bs.slot_id}`;
                            return (
                              <span key={bs.slot_id} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                                {label} · {bs.daily_playbacks_allocated} spots/day
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => navigate(`/bookings/${b.id}`)}
                      className="shrink-0 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                      View <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Details */}
        <div className="rounded-xl border bg-card p-6 space-y-6">
          <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
            <Field label="Space type" value={fmt(space.space_type)} />
            {space.display_type && <Field label="Display type" value={fmt(space.display_type)} />}
            {address && <Field label="Address" value={address} />}
            <Field label="CPM" value={`$${space.cpm}`} />
            {space.est_daily_impressions != null && (
              <Field label="Est. daily impressions" value={space.est_daily_impressions.toLocaleString()} />
            )}
            {dimensions && <Field label="Dimensions" value={dimensions} />}
          </div>

          {space.description && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">Description</p>
              <p className="text-sm text-foreground whitespace-pre-wrap">{space.description}</p>
            </div>
          )}

          {space.interests && space.interests.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Interests</p>
              <div className="flex flex-wrap gap-2">
                {space.interests.map(tag => (
                  <span key={tag} className="rounded-full bg-[#fff3e0] px-3 py-1 text-xs font-medium text-[#9a4f00]">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Photos */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Photos</h2>
            {isOwner && (
              <Button size="sm" variant="outline" className="gap-1.5"
                disabled={uploading || images.length >= 10}
                onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-4 w-4" />
                {uploading ? "Uploading…" : "Upload photo"}
              </Button>
            )}
          </div>

          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp"
            className="hidden" onChange={handleUpload} />

          {images.length === 0 ? (
            isOwner ? (
              <button disabled={uploading} onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border-2 border-dashed border-[#d7dce3] py-16 flex flex-col items-center gap-3 text-muted-foreground hover:border-[#3a47c2] hover:text-[#3a47c2] transition-colors disabled:pointer-events-none">
                <Plus className="h-8 w-8" />
                <div className="text-center">
                  <p className="font-medium">Upload the first photo</p>
                  <p className="text-sm mt-0.5">JPEG, PNG or WebP · max 5 MB · up to 10 photos</p>
                </div>
              </button>
            ) : (
              <p className="text-sm text-muted-foreground py-8 text-center">No photos uploaded yet.</p>
            )
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {images.map(img => (
                <div key={img.id} className="relative rounded-xl overflow-hidden border group">
                  <div className="aspect-video bg-muted">
                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                  </div>
                  {img.is_primary && (
                    <div className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-[#3a47c2] px-2 py-0.5 text-xs font-medium text-white">
                      <Star className="h-3 w-3 fill-white" /> Primary
                    </div>
                  )}
                  {isOwner && (
                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/60 to-transparent px-3 py-2 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
                      {!img.is_primary && (
                        <button onClick={() => handleSetPrimary(img.id)}
                          disabled={imageActioning === img.id}
                          className="text-xs text-white font-medium hover:underline disabled:opacity-50">
                          Set as primary
                        </button>
                      )}
                      <button onClick={() => setPendingDeleteImageId(img.id)}
                        className="ml-auto text-white hover:text-red-300" title="Delete photo">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {isOwner && images.length < 10 && (
                <button disabled={uploading} onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl border-2 border-dashed border-[#d7dce3] aspect-video flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground hover:border-[#3a47c2] hover:text-[#3a47c2] transition-colors disabled:pointer-events-none">
                  <Plus className="h-6 w-6" />
                  Add photo
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── Time Slots ──────────────────────────────────────────────────────── */}
        {slots.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Time slots</h2>
            {visibleScreens.map(screen => {
              const screenSlots = slots.filter(s => s.screen_id === screen.id);
              if (screenSlots.length === 0) return null;
              const cards = groupSlotsByCard(screenSlots);
              return (
                <div key={screen.id} className="space-y-3">
                  {visibleScreens.length > 1 && (
                    <h3 className="text-sm font-semibold text-muted-foreground">{screen.label}</h3>
                  )}
                  <div className="space-y-2">
                    {cards.map(card => {
                      const primary = card.slots[0];
                      const isGroup = card.slots.length > 1;
                      const isEditingGroup =
                        editingTarget?.type === "group" &&
                        editingTarget.groupId === card.groupId;
                      const isEditingSingle =
                        !isGroup &&
                        editingTarget?.type === "slot" &&
                        editingTarget.slotId === primary.id;
                      const isEditingCard = isEditingGroup || isEditingSingle;
                      const isExpanded =
                        isGroup && ((card.groupId !== null && card.hasDivergence) || !!expandedGroupKeys[card.key]);
                      const formComplete = isSlotEditFormComplete(
                        slotEditForm,
                        isEditingGroup ? card.varies : undefined,
                      );

                      return (
                        <div key={card.key} className="rounded-xl border bg-card p-4 space-y-3">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold">
                                  {card.varies.label ? "Multiple labels" : primary.label}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {card.varies.times
                                    ? "Times vary by day"
                                    : `${fmtTime(primary.start_time)}–${fmtTime(primary.end_time)} UTC`}
                                </span>
                                <div className="flex items-center gap-1 flex-wrap">
                                  {card.slots.map(s => (
                                    <span
                                      key={s.id}
                                      className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                                    >
                                      {SHORT_DAYS[s.day_of_week] ?? dayName(s.day_of_week)}
                                    </span>
                                  ))}
                                </div>
                                {card.hasDivergence && (
                                  <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                                    Customized per day
                                  </span>
                                )}
                              </div>

                              {isEditingCard ? (
                                <div className="mt-3 space-y-1.5">
                                  {isEditingGroup && card.hasDivergence && (
                                    <p className="text-[11px] text-muted-foreground">
                                      Leave varied fields blank to keep each day's value
                                      {card.varies.times ? " (set both Start and End to change all times)" : ""}.
                                    </p>
                                  )}
                                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                    <div className="space-y-1">
                                      <Label className="text-xs">Start (UTC)</Label>
                                      <Input type="time" step={1800}
                                        value={slotEditForm.start_time}
                                        onChange={e => setSlotEditForm(f => ({ ...f, start_time: e.target.value }))}
                                        className="h-8 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-xs">End (UTC)</Label>
                                      <Input type="time" step={1800}
                                        value={slotEditForm.end_time}
                                        onChange={e => setSlotEditForm(f => ({ ...f, end_time: e.target.value }))}
                                        className="h-8 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-xs">Imp / play</Label>
                                      <Input type="number" min="1"
                                        placeholder={isEditingGroup && card.varies.impressions ? "Varies" : undefined}
                                        value={slotEditForm.est_impressions_per_playback}
                                        onChange={e => setSlotEditForm(f => ({ ...f, est_impressions_per_playback: e.target.value }))}
                                        className="h-8 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-xs">Daily cap</Label>
                                      <Input type="number" min="1"
                                        placeholder={isEditingGroup && card.varies.capacity ? "Varies" : undefined}
                                        value={slotEditForm.daily_capacity_playbacks}
                                        onChange={e => setSlotEditForm(f => ({ ...f, daily_capacity_playbacks: e.target.value }))}
                                        className="h-8 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-xs">Price / day ($)</Label>
                                      <Input type="number" min="0.01" step="0.01"
                                        placeholder={isEditingGroup && card.varies.price ? "Varies" : undefined}
                                        value={slotEditForm.total_price}
                                        onChange={e => setSlotEditForm(f => ({ ...f, total_price: e.target.value }))}
                                        className="h-8 text-sm rounded-md border-[#d7dce3] shadow-none focus-visible:ring-[#3a47c2]"
                                      />
                                      {slotPriceTooPrecise(slotEditForm) && (
                                        <p role="alert" className="text-xs text-red-600">{WHOLE_CENTS_ERROR}</p>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              ) : !card.hasDivergence ? (
                                <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                                  <span>{primary.est_impressions_per_playback.toLocaleString()} imp/play</span>
                                  <span>{primary.daily_capacity_playbacks.toLocaleString()} plays/day cap</span>
                                  <span>{fmtPrice(primary.total_price)}/day</span>
                                </div>
                              ) : null}
                            </div>

                            {isOwner && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isEditingCard ? (
                                  <>
                                    <Button size="sm" variant="outline" disabled={slotSaving}
                                      onClick={() => setEditingTarget(null)}>
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button size="sm" disabled={slotSaving || !formComplete}
                                      onClick={() => handleSlotSave(primary.screen_id)}
                                      className="bg-[#3a47c2] text-white hover:bg-[#2f3a9e]">
                                      {slotSaving ? "Saving…" : "Save"}
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    {isGroup && (card.groupId === null || !card.hasDivergence) && (
                                      <Button
                                        size="sm"
                                        variant={card.groupId ? "ghost" : "outline"}
                                        className={card.groupId ? "text-xs text-muted-foreground" : "gap-1.5"}
                                        onClick={() =>
                                          setExpandedGroupKeys(prev => ({
                                            ...prev,
                                            [card.key]: !prev[card.key],
                                          }))
                                        }
                                      >
                                        {!card.groupId && !isExpanded && <Pencil className="h-3.5 w-3.5" />}
                                        {isExpanded ? "Hide days" : card.groupId ? "Customize days" : "Edit days"}
                                      </Button>
                                    )}
                                    {(!isGroup || card.groupId !== null) && <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        isGroup
                                          ? startSlotEdit({ type: "group", groupId: card.groupId! }, toGroupEditForm(card), card.varies)
                                          : startSlotEdit({ type: "slot", slotId: primary.id }, toSlotEditForm(primary))
                                      }
                                      className="gap-1.5"
                                    >
                                      <Pencil className="h-3.5 w-3.5" /> {isGroup ? "Edit all" : "Edit"}
                                    </Button>}
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={deletingSlot}
                                      onClick={() => setPendingDeleteSlot(card)}
                                      className="text-destructive hover:text-destructive"
                                      aria-label={isGroup ? "Delete slot group" : "Delete slot"}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {isExpanded && (
                            <div className="border-t pt-3 space-y-2">
                              {card.slots.map(slot => {
                                const isEditingDay =
                                  editingTarget?.type === "slot" && editingTarget.slotId === slot.id;
                                return (
                                  <div
                                    key={slot.id}
                                    className="flex items-start justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2"
                                  >
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 text-xs font-medium">
                                        <span>{dayName(slot.day_of_week)}</span>
                                        {card.varies.label && (
                                          <span className="text-muted-foreground font-normal">· {slot.label}</span>
                                        )}
                                        <span className="text-muted-foreground font-normal">
                                          {fmtTime(slot.start_time)}–{fmtTime(slot.end_time)} UTC
                                        </span>
                                      </div>
                                      {isEditingDay ? (
                                        <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2">
                                          <Input type="time" step={1800}
                                            value={slotEditForm.start_time}
                                            onChange={e => setSlotEditForm(f => ({ ...f, start_time: e.target.value }))}
                                            className="h-7 text-xs"
                                            aria-label="Start time"
                                          />
                                          <Input type="time" step={1800}
                                            value={slotEditForm.end_time}
                                            onChange={e => setSlotEditForm(f => ({ ...f, end_time: e.target.value }))}
                                            className="h-7 text-xs"
                                            aria-label="End time"
                                          />
                                          <Input type="number" min="1"
                                            value={slotEditForm.est_impressions_per_playback}
                                            onChange={e => setSlotEditForm(f => ({ ...f, est_impressions_per_playback: e.target.value }))}
                                            className="h-7 text-xs"
                                            aria-label="Imp / play"
                                          />
                                          <Input type="number" min="1"
                                            value={slotEditForm.daily_capacity_playbacks}
                                            onChange={e => setSlotEditForm(f => ({ ...f, daily_capacity_playbacks: e.target.value }))}
                                            className="h-7 text-xs"
                                            aria-label="Daily cap"
                                          />
                                          <Input type="number" min="0.01" step="0.01"
                                            value={slotEditForm.total_price}
                                            onChange={e => setSlotEditForm(f => ({ ...f, total_price: e.target.value }))}
                                            className="h-7 text-xs"
                                            aria-label="Price / day"
                                          />
                                          {slotPriceTooPrecise(slotEditForm) && (
                                            <p role="alert" className="col-span-full text-xs text-red-600">{WHOLE_CENTS_ERROR}</p>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                                          <span>{slot.est_impressions_per_playback.toLocaleString()} imp/play</span>
                                          <span>{slot.daily_capacity_playbacks.toLocaleString()} plays/day</span>
                                          <span>{fmtPrice(slot.total_price)}/day</span>
                                        </div>
                                      )}
                                    </div>
                                    {isOwner && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        {isEditingDay ? (
                                          <>
                                            <Button size="sm" variant="outline" disabled={slotSaving}
                                              onClick={() => setEditingTarget(null)}>
                                              <X className="h-3 w-3" />
                                            </Button>
                                            <Button size="sm" disabled={slotSaving || !formComplete}
                                              onClick={() => handleSlotSave(slot.screen_id)}
                                              className="bg-[#3a47c2] text-white hover:bg-[#2f3a9e]">
                                              {slotSaving ? "…" : "Save"}
                                            </Button>
                                          </>
                                        ) : (
                                          <>
                                            <Button size="sm" variant="ghost"
                                              onClick={() => startSlotEdit({ type: "slot", slotId: slot.id }, toSlotEditForm(slot))}
                                              className="h-7 px-2 text-xs gap-1">
                                              <Pencil className="h-3 w-3" /> Edit day
                                            </Button>
                                            <Button size="sm" variant="ghost" disabled={deletingSlot}
                                              onClick={() => setPendingDeleteSlot(groupSlotsByCard([{ ...slot, slot_group_id: null }])[0])}
                                              aria-label={`Delete ${dayName(slot.day_of_week)}`}
                                              className="h-7 px-2 text-destructive hover:text-destructive">
                                              <Trash2 className="h-3 w-3" />
                                            </Button>
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Today's usage ───────────────────────────────────────────────────── */}
        {isOwner && hasUsageData && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Today's usage</h2>
            <div className="rounded-xl border bg-card p-6 space-y-6">
              {usageSlots.map(slot => (
                <div key={slot.id}>
                  <div className="flex items-center justify-between text-sm mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium">{fmt(slot.label)}</span>
                      <span className="text-xs text-muted-foreground">
                        {slot.total_allocated_playbacks.toLocaleString()} / {slot.daily_capacity_playbacks.toLocaleString()} plays allocated
                      </span>
                    </div>
                    <span className="text-xs font-medium shrink-0">
                      {Math.round(slot.pct_capacity_sold)}% sold
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-[#3a47c2] rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, slot.pct_capacity_sold)}%` }}
                    />
                  </div>
                  {slot.bookings && slot.bookings.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {slot.bookings.map(b => (
                        <div key={b.booking_id}
                          className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Booking #{b.booking_id}</span>
                          <span>
                            {b.used_today} / {b.daily_playbacks_allocated} spots used
                            {" · "}
                            <span className={b.remaining_today === 0 ? "text-green-600" : ""}>
                              {b.remaining_today} remaining
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Screens ─────────────────────────────────────────────────────────── */}
        {isOwner && screenAllowance && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Screens</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {screenAllowance.active_count} of {screenAllowance.allowance} running screen
                  {screenAllowance.allowance === 1 ? "" : "s"} used across all your spaces
                </p>
              </div>
              <Button size="sm" variant="outline" disabled={!space.is_active}
                onClick={() => navigate(`/spaces/${space.id}/screens/new`)}>
                <Plus className="h-4 w-4 mr-1" /> Add screen
              </Button>
            </div>

            {!space.is_active ? (
              <p className="text-xs text-muted-foreground">
                This space is deactivated, so its screens are off. Reactivate it to add or run screens.
              </p>
            ) : screensLeftOnPlan === 0 && (
              billing?.plan === "premium" && billing.block_purchase ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-xs text-muted-foreground">
                    You're using all {screenAllowance.allowance} screens you've paid for. Deactivate a screen to run another, or add more:
                  </p>
                  <BuyScreensButton size="sm" purchase={billing.block_purchase} />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {screenAllowance.active_count} of {screenAllowance.allowance} running screen slots used. Deactivate a running screen to activate another, or{" "}
                  <button className="font-semibold underline" onClick={() => navigate("/settings/upgrade/broadcaster")}>
                    upgrade to Premium
                  </button>{" "}
                  to run more.
                </p>
              )
            )}

            {ownedScreens.length === 0 ? (
              <p className="text-sm text-muted-foreground">No screens in this space yet.</p>
            ) : (
              <div className="space-y-3">
                {ownedScreens.map(screen => {
                  const status = screenStatus(screen);
                  return (
                    <div key={screen.id}
                      className="rounded-xl border bg-card p-4 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium truncate">{screen.label}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            status.tone === "default"
                              ? "bg-[rgba(58,71,194,0.1)] text-[#3a47c2]"
                              : status.tone === "running"
                                ? "bg-green-100 text-green-700"
                                : "bg-muted text-muted-foreground"
                          }`}>
                            {status.label}
                          </span>
                        </div>
                        {status.hint && <p className="text-xs text-muted-foreground mt-0.5">{status.hint}</p>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {screen.is_active ? (
                          <>
                            {!screen.is_default && (
                              <Button variant="outline" size="sm" disabled={defaultingScreenId === screen.id || togglingScreenId === screen.id}
                                onClick={() => handleMakeDefault(screen)}>
                                <Star className="h-4 w-4 mr-1" />
                                {defaultingScreenId === screen.id ? "Saving…" : "Make default"}
                              </Button>
                            )}
                            <Button variant="outline" size="sm" disabled={togglingScreenId === screen.id}
                              onClick={() => handleToggleScreenActive(screen, false)}>
                              <Power className="h-4 w-4 mr-1" />
                              {togglingScreenId === screen.id ? "Saving…" : "Deactivate"}
                            </Button>
                          </>
                        ) : (
                          <Button variant="outline" size="sm" disabled={togglingScreenId === screen.id || !space.is_active}
                            className="text-green-600 hover:text-green-700 hover:border-green-300"
                            onClick={() => handleToggleScreenActive(screen, true)}>
                            <Power className="h-4 w-4 mr-1" />
                            {togglingScreenId === screen.id ? "Saving…" : "Activate"}
                          </Button>
                        )}
                        <Button variant="outline" size="sm"
                          className="text-red-600 hover:text-red-700 hover:border-red-300"
                          onClick={() => setPendingDeleteScreen(screen)}>
                          <Trash2 className="h-4 w-4 mr-1" /> Delete
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Screen devices ──────────────────────────────────────────────────── */}
        {isOwner && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Screen devices</h2>

            {/* Pair a device */}
            <div className="rounded-xl border bg-card p-6">
              <h3 className="text-sm font-semibold mb-1">Pair a new device</h3>
              <p className="text-xs text-muted-foreground mb-4">
                Generate a code for the screen you're setting up, then open {window.location.origin}/player on
                the device and enter it there.
              </p>
              {visibleScreens.length === 0 ? (
                <p className="text-sm text-muted-foreground">Add a screen to this space before pairing a device.</p>
              ) : (
                <div className="space-y-3">
                  {visibleScreens.map(screen => (
                    <ScreenPairingCode key={screen.id} spaceId={Number(id)} screen={screen} />
                  ))}
                </div>
              )}
            </div>

            {/* Device list */}
            {devices.length > 0 ? (
              <div className="space-y-3">
                {devices.map(device => (
                  <div key={device.device_id}
                    className="rounded-xl border bg-card p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Cpu className="h-5 w-5 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium font-mono truncate">
                            {device.device_id.length > 12
                              ? `…${device.device_id.slice(-12)}`
                              : device.device_id}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                            device.online
                              ? "bg-green-100 text-green-700"
                              : "bg-muted text-muted-foreground"
                          }`}>
                            {device.online ? "online" : "offline"}
                          </span>
                          {visibleScreens.length > 1 && (
                            <span className="text-xs text-muted-foreground">
                              {visibleScreens.find(screen => screen.id === device.screen_id)?.label}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {device.last_seen
                            ? `Last seen ${new Date(device.last_seen).toLocaleString()}`
                            : `Paired ${new Date(device.paired_at).toLocaleDateString()} · never checked in`}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="outline" size="sm"
                      className="text-red-600 hover:text-red-700 hover:border-red-300 shrink-0"
                      onClick={() => setPendingDeactivateId(device.device_id)}>
                      Deactivate
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No devices paired yet.</p>
            )}
          </div>
        )}
      </div>

      {/* ── Modals & dialogs ──────────────────────────────────────────────────── */}

      {isOwner && space && (
        <EditSpaceModal open={editOpen} onOpenChange={setEditOpen} space={space} />
      )}

      {/* Delete space */}
      <AlertDialog open={deleteSpaceOpen} onOpenChange={setDeleteSpaceOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{space.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the space and all its photos. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep space</AlertDialogCancel>
            <AlertDialogAction disabled={deletingSpace} onClick={handleDeleteSpace}
              className="bg-red-600 text-white hover:bg-red-700">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete image */}
      <AlertDialog open={!!pendingDeleteImageId}
        onOpenChange={open => { if (!open) setPendingDeleteImageId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this photo?</AlertDialogTitle>
            <AlertDialogDescription>
              The photo will be permanently removed from this space.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteImage}
              className="bg-red-600 text-white hover:bg-red-700">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete screen */}
      <AlertDialog open={!!pendingDeleteScreen}
        onOpenChange={open => { if (!open) setPendingDeleteScreen(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{pendingDeleteScreen?.label}"?</AlertDialogTitle>
            <AlertDialogDescription>
              The screen stops playing and no longer counts toward your plan's screen limit. Its time
              slots, paired devices and booking history are kept.
              {pendingDeleteScreen?.is_default && " It's your default screen, so your next screen becomes the default."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep screen</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteScreen} disabled={deletingScreen}
              className="bg-red-600 text-white hover:bg-red-700">
              {deletingScreen ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete slot / slot group */}
      <AlertDialog open={!!pendingDeleteSlot}
        onOpenChange={open => { if (!open) setPendingDeleteSlot(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeleteSlot?.varies.label
                ? "Delete slot group"
                : `Delete "${pendingDeleteSlot?.slots[0].label}"`}{" "}
              on {pendingDeleteSlot?.slots.map(s => SHORT_DAYS[s.day_of_week] ?? dayName(s.day_of_week)).join(", ")}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeleteSlot && pendingDeleteSlot.slots.length > 1
                ? `This removes all ${pendingDeleteSlot.slots.length} days in this slot group. Slots with existing bookings cannot be deleted.`
                : "This removes the time slot. Slots with existing bookings cannot be deleted."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep slot</AlertDialogCancel>
            <AlertDialogAction
              onClick={e => {
                e.preventDefault();
                handleSlotDelete();
              }}
              disabled={deletingSlot}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {deletingSlot ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Deactivate device */}
      <AlertDialog open={!!pendingDeactivateId}
        onOpenChange={open => { if (!open) setPendingDeactivateId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate this device?</AlertDialogTitle>
            <AlertDialogDescription>
              The device will stop polling for content. You can pair it again with a new code.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeactivateDevice} disabled={deactivating}
              className="bg-red-600 text-white hover:bg-red-700">
              {deactivating ? "Deactivating…" : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default SpaceDetail;
