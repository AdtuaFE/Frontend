/**
 * Campaign asset pool E2E test (Ticket 56).
 *
 * Covers both directions:
 *   1. Upload an ad on the campaign page's Ads section, pick + deselect + re-pick it in Book a space.
 *   2. Upload a fresh ad during booking creation and verify it appears in the campaign Ads pool.
 */
import { test, expect } from "@playwright/test";
import { loginAs, ADVERTISER, BROADCASTER } from "./helpers/auth";
import { activateCampaign, seedCampaign, seedScreen, seedSlot, seedSpace, weekWindow } from "./helpers/seed";
import * as path from "path";

const API = process.env.E2E_API_URL ?? "http://localhost:3000";

async function fillAndSubmitBooking(dialog: ReturnType<import("@playwright/test").Page["getByRole"]>) {
  const firstSlot = dialog.getByRole("checkbox").first();
  if (!(await firstSlot.isChecked())) await firstSlot.check();
  await dialog.getByPlaceholder(/e\.g\./i).first().fill("5");
  const [start, end] = weekWindow(3);
  await dialog.getByLabel(/start date/i).fill(start);
  await dialog.getByLabel(/end date/i).fill(end);
  await expect(dialog.getByText(/^total:/i)).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole("button", { name: /send booking request/i }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
}

test.describe.serial("Campaign asset pool", () => {
  const state = { campaignId: 0, campaignName: "", spaceId: 0, spaceName: "" };

  test("1. Setup active space and campaign, upload an ad in campaign Ads", async ({ page }) => {
    await loginAs(page, BROADCASTER.email, BROADCASTER.password);
    const space = await seedSpace(page, { name: `E2E Pool Space ${Date.now()}` });
    const screen = await seedScreen(page, space.id);
    const csrf = (await page.context().cookies()).find(c => c.name === "csrf")?.value ?? "";
    const actRes = await page.request.patch(`${API}/api/spaces/${space.id}/screens/${screen.id}`, {
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      data: JSON.stringify({ is_active: true }),
    });
    expect(actRes.ok()).toBe(true);
    await seedSlot(page, space.id, screen.id, 1);
    state.spaceId = space.id;
    state.spaceName = space.name;

    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    const campaign = await seedCampaign(page, { name: `E2E Pool Campaign ${Date.now()}` });
    await activateCampaign(page, campaign.id);
    state.campaignId = campaign.id;
    state.campaignName = campaign.name;

    await page.goto(`/campaigns/${state.campaignId}`);
    await page.waitForLoadState("networkidle");
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(path.join(import.meta.dirname, "fixtures", "test-creative.jpg"));
    await expect(page.getByText("test-creative.jpg")).toBeVisible({ timeout: 10_000 });
  });

  test("2. Reuse, deselect, and auto-pool fresh upload in Book a space", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await page.goto(`/spaces/${state.spaceId}`);
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: /^book space$/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: state.campaignName }).click();

    const poolCard = dialog.getByRole("button", { name: /test-creative\.jpg/i });
    await expect(poolCard).toBeVisible({ timeout: 10_000 });
    await poolCard.click();
    await expect(poolCard).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: /^clear$/i }).click();
    await expect(poolCard).toHaveAttribute("aria-pressed", "false");

    await poolCard.click();
    await fillAndSubmitBooking(dialog);
  });

  test("3. Remove uploaded ad, re-attach fresh upload, and verify auto-pool on Campaign page", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await page.goto(`/spaces/${state.spaceId}`);
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: /^book space$/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: state.campaignName }).click();

    const fixture = path.join(import.meta.dirname, "fixtures", "test-creative.jpg");
    await dialog.locator('input[type="file"]').setInputFiles(fixture);
    await dialog.getByRole("button", { name: /^remove$/i }).click();
    await expect(dialog.getByRole("button", { name: /or upload a new ad/i })).toBeVisible();

    await dialog.locator('input[type="file"]').setInputFiles(fixture);
    await fillAndSubmitBooking(dialog);

    await page.goto(`/campaigns/${state.campaignId}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("test-creative.jpg")).toHaveCount(2, { timeout: 10_000 });
  });
});
