import { describe, expect, it } from "vitest";
import {
  campaignAssetLabel,
  campaignAssetMeta,
  creativeError,
  spotsFor,
  togglePoolCreative,
  type CampaignAsset,
} from "./creative";

describe("spotsFor", () => {
  it("uses one spot for anything up to 15 seconds", () => {
    expect(spotsFor(0)).toBe(1);
    expect(spotsFor(1)).toBe(1);
    expect(spotsFor(15)).toBe(1);
  });

  it("starts a new spot each time 15 seconds runs over", () => {
    expect(spotsFor(16)).toBe(2);
    expect(spotsFor(30)).toBe(2);
    expect(spotsFor(31)).toBe(3);
  });
});

describe("creativeError", () => {
  const file = (type: string, bytes = 10) => new File([new Uint8Array(bytes)], "ad", { type });

  it("accepts the image and video types the backend takes", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/quicktime"]) {
      expect(creativeError(file(type))).toBeNull();
    }
  });

  it("rejects other types", () => {
    expect(creativeError(file("video/webm"))).toMatch(/MP4 or MOV/);
    expect(creativeError(file("application/pdf"))).toMatch(/JPEG/);
  });

  it("rejects files over 100 MB", () => {
    const big = file("image/png");
    Object.defineProperty(big, "size", { value: 100 * 1024 * 1024 + 1 });
    expect(creativeError(big)).toMatch(/100 MB/);
  });
});

describe("campaignAsset helpers", () => {
  it("falls back to storage filename or id when original_name is missing", () => {
    expect(campaignAssetLabel({ id: 1, original_name: "spring.mp4", storage_path: "campaigns/1/abc.mp4" })).toBe("spring.mp4");
    expect(campaignAssetLabel({ id: 2, original_name: null, storage_path: "campaigns/1/abc.mp4" })).toBe("abc.mp4");
  });

  it("derives spot count from video duration and keeps images at 1 spot", () => {
    expect(campaignAssetMeta({ mime_type: "video/mp4", duration_seconds: 20 })).toEqual({
      seconds: 20,
      video: true,
      spots: 2,
    });
    expect(campaignAssetMeta({ mime_type: "image/png", duration_seconds: 20 })).toEqual({
      seconds: 15,
      video: false,
      spots: 1,
    });
  });

  it("toggles an already-selected pool creative off and switches between creatives", () => {
    const a: CampaignAsset = {
      id: 1,
      campaign_id: 7,
      storage_path: "campaigns/7/a.png",
      mime_type: "image/png",
      duration_seconds: 15,
      original_name: "a.png",
      signed_url: null,
      created_at: "2026-12-14T00:00:00Z",
    };
    const b: CampaignAsset = { ...a, id: 2, mime_type: "video/mp4", duration_seconds: 20, original_name: "b.mp4" };

    const pickedA = togglePoolCreative(null, a);
    expect(pickedA).toEqual({ kind: "pool", asset: a, seconds: 15, video: false });
    expect(togglePoolCreative(pickedA, a)).toBeNull();
    expect(togglePoolCreative(pickedA, b)).toEqual({ kind: "pool", asset: b, seconds: 20, video: true });
  });
});
