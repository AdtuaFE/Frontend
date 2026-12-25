/**
 * Campaign asset pool E2E test (Ticket 56).
 *
 * Covers both directions, through the booking flow advertisers actually use (screen detail, then
 * Review request, then Send request):
 *   1. Upload an ad in the campaign page's Ads section.
 *   2. Pick that saved ad on Review request, take it off and pick it again, and send the request.
 *   3. Upload a fresh ad on Review request instead, send, and see it saved to the campaign's Ads.
 *
 * Space/screen/slot setup is seeded through the API, as in booking-lifecycle.spec.ts.
 *
 * Run with: npx playwright test campaign-assets --headed  (to watch)
 */
import { test, expect, type Page } from "@playwright/test";
import { loginAs, ADVERTISER, BROADCASTER } from "./helpers/auth";
import { activateCampaign, seedActiveScreen, seedCampaign, seedSlot, seedSpace, topUpWallet, weekWindow } from "./helpers/seed";
import * as path from "path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "test-creative.jpg");
const AD_NAME = "test-creative.jpg";

const state = { campaignId: 0, spaceId: 0, spaceName: "" };

/** Screen detail with the campaign picked → Review request. Lands on /spaces/:id/request. */
async function openReviewRequest(page: Page) {
  await page.goto(`/spaces/${state.spaceId}?campaign=${state.campaignId}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(state.spaceName, { timeout: 10_000 });

  // The panel's single time slot is picked for us; Review request turns on once the price is back.
  const panel = page.getByRole("complementary", { name: /book this screen/i });
  const review = panel.getByRole("button", { name: /^review request$/i });
  await expect(review).toBeEnabled({ timeout: 15_000 });
  await review.click();
  await expect(page).toHaveURL(/\/request$/);
}

async function sendRequest(page: Page) {
  const send = page.getByRole("button", { name: /^send request$/i });
  await expect(send).toBeEnabled({ timeout: 15_000 });
  await send.click();
  await expect(page.getByRole("heading", { name: /^request sent$/i })).toBeVisible({ timeout: 10_000 });
}

test.describe.serial("Campaign asset pool", () => {
  test("1. Setup a bookable screen and a campaign, upload an ad in the campaign's Ads", async ({ page }) => {
    await loginAs(page, BROADCASTER.email, BROADCASTER.password);
    const space = await seedSpace(page, { name: `E2E Pool Space ${Date.now()}` });
    const screen = await seedActiveScreen(page, space.id);
    await seedSlot(page, space.id, screen.id, 1);
    state.spaceId = space.id;
    state.spaceName = space.name;

    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    // Two requests go out below; each holds money, so make sure the wallet covers them.
    await topUpWallet(page);
    // The screen detail fills in the campaign's dates (from the 3-day notice cutoff on), so the
    // campaign runs long enough for the seeded slot's weekday to fall inside them.
    const campaign = await seedCampaign(page, { name: `E2E Pool Campaign ${Date.now()}`, end_date: weekWindow(14)[1] });
    await activateCampaign(page, campaign.id);
    state.campaignId = campaign.id;

    await page.goto(`/campaigns/${state.campaignId}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { name: /^ads$/i })).toBeVisible({ timeout: 10_000 });
    await page.locator('input[type="file"]').setInputFiles(FIXTURE);
    await expect(page.getByRole("button", { name: `Remove ${AD_NAME}` })).toHaveCount(1, { timeout: 10_000 });
  });

  test("2. Pick the saved ad on Review request, take it off, pick it again, and send", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await openReviewRequest(page);

    const saved = page.getByRole("group", { name: /existing campaign ads/i });
    const card = saved.getByRole("button", { name: new RegExp(AD_NAME.replace(".", "\\.")) });
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect(card).toHaveAttribute("aria-pressed", "false");
    await card.click();

    // Picking it shows the ad in the request summary, with a way to take it off again.
    const removeAd = page.getByRole("button", { name: /^remove ad$/i });
    await expect(removeAd).toBeVisible();
    await removeAd.click();
    await expect(card).toHaveAttribute("aria-pressed", "false");

    await card.click();
    await expect(removeAd).toBeVisible();
    await sendRequest(page);
  });

  test("3. Upload a fresh ad on Review request, send, and find it saved in the campaign's Ads", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await openReviewRequest(page);

    // Upload, take it off, and upload again: the picker comes back each time.
    await page.locator('input[type="file"]').setInputFiles(FIXTURE);
    const removeAd = page.getByRole("button", { name: /^remove ad$/i });
    await expect(removeAd).toBeVisible({ timeout: 10_000 });
    await removeAd.click();
    await expect(page.getByRole("button", { name: /or upload a new ad/i })).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles(FIXTURE);
    await expect(removeAd).toBeVisible({ timeout: 10_000 });
    await sendRequest(page);

    // A fresh upload is saved to the campaign's ads once the request goes in: now there are two.
    await page.goto(`/campaigns/${state.campaignId}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: `Remove ${AD_NAME}` })).toHaveCount(2, { timeout: 10_000 });
  });
});
