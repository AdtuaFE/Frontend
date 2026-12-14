import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CampaignAsset, Creative } from "@/lib/creative";

const mockQueryResult = vi.hoisted(() => ({
  data: [] as CampaignAsset[],
  isError: false,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => mockQueryResult,
}));

import { CreativePicker } from "./CreativePicker";

const sampleAsset: CampaignAsset = {
  id: 11,
  campaign_id: 5,
  storage_path: "campaigns/5/hero.png",
  mime_type: "image/png",
  duration_seconds: 15,
  original_name: "hero.png",
  signed_url: "https://example.com/hero.png",
  created_at: "2026-12-14T00:00:00Z",
};

describe("CreativePicker rendering", () => {
  it("renders pool assets with Clear button only when a pool asset is selected", () => {
    mockQueryResult.data = [sampleAsset];
    mockQueryResult.isError = false;

    const unselectedHtml = renderToStaticMarkup(
      <CreativePicker id="ad" campaignId={5} value={null} onChange={() => {}} />,
    );
    expect(unselectedHtml).toContain("Reuse a campaign ad");
    expect(unselectedHtml).toContain("hero.png");
    expect(unselectedHtml).toContain('aria-pressed="false"');
    expect(unselectedHtml).not.toContain(">Clear<");

    const selectedPool: Creative = { kind: "pool", asset: sampleAsset, seconds: 15, video: false };
    const selectedHtml = renderToStaticMarkup(
      <CreativePicker id="ad" campaignId={5} value={selectedPool} onChange={() => {}} />,
    );
    expect(selectedHtml).toContain('aria-pressed="true"');
    expect(selectedHtml).toContain(">Clear<");
  });

  it("renders Change and Remove buttons for an uploaded file", () => {
    mockQueryResult.data = [];
    mockQueryResult.isError = false;
    const uploaded: Creative = {
      kind: "upload",
      file: new File([new Uint8Array(1024)], "spot.mp4", { type: "video/mp4" }),
      seconds: 20,
      video: true,
    };

    const html = renderToStaticMarkup(
      <CreativePicker id="ad" campaignId={5} value={uploaded} onChange={() => {}} />,
    );
    expect(html).toContain("spot.mp4");
    expect(html).toContain(">Change<");
    expect(html).toContain(">Remove<");
  });

  it("shows an inline warning if saved campaign ads fail to load", () => {
    mockQueryResult.data = [];
    mockQueryResult.isError = true;

    const html = renderToStaticMarkup(
      <CreativePicker id="ad" campaignId={5} value={null} onChange={() => {}} />,
    );
    expect(html).toContain("t load saved campaign ads");
    expect(html).toContain("Choose your ad");
  });
});
