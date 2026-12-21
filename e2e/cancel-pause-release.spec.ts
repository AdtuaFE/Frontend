/**
 * Cancel booking, Pause ads and Release slot (ticket 70, PR #40).
 *
 * One approved booking with two time slots (Lunch Mon to Fri, Evenings every day), walked through
 * every action on the advertiser's booking detail: the cancel sheet inside the free window, pause
 * and resume Lunch, release Evenings, then cancel. The first cancel gets a faked 409 (the fee went
 * up since the preview) to check the sheet stays open and refreshes instead of cancelling.
 *
 * Needs the backend from Adtua/Backend#42. The broadcaster account must have room on its plan to
 * switch one more screen on (new screens start inactive).
 *
 * Run with: npx playwright test cancel-pause-release --headed  (to watch)
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { loginAs, BROADCASTER, ADVERTISER } from "./helpers/auth";
import { seedSpace, seedScreen, seedSlot, seedCampaign, activateCampaign, weekWindow } from "./helpers/seed";

const API = process.env.E2E_API_URL ?? "http://localhost:3000";
const CONFLICT = "The amount changed since you looked — check the new numbers before you confirm.";

const state = { spaceId: 0, screenId: 0, bookingId: 0, lunch: [] as number[], evenings: [] as number[] };

async function csrf(page: Page): Promise<string> {
  return (await page.context().cookies()).find(c => c.name === "csrf")?.value ?? "";
}

async function slotStatuses(page: Page): Promise<Record<number, string>> {
  const res = await page.request.get(`${API}/api/bookings/${state.bookingId}`);
  const booking: { booking_slots: { slot_id: number; status: string }[] } = (await res.json()).data;
  return Object.fromEntries(booking.booking_slots.map(s => [s.slot_id, s.status]));
}

test.describe.serial("Cancel, pause and release an approved booking", () => {

  test("1. Broadcaster has a running screen with Lunch and Evenings", async ({ page }) => {
    await loginAs(page, BROADCASTER.email, BROADCASTER.password);
    const space = await seedSpace(page, { name: `E2E Cancel Space ${Date.now()}` });
    const screen = await seedScreen(page, space.id, `Lobby ${Date.now() % 100000}`);
    const on = await page.request.patch(`${API}/api/spaces/${space.id}/screens/${screen.id}`, {
      headers: { "Content-Type": "application/json", "X-CSRF-Token": await csrf(page) },
      data: JSON.stringify({ is_active: true }),
    });
    expect(on.ok(), `switching the screen on: ${await on.text()}`).toBeTruthy();

    for (const day of [1, 2, 3, 4, 5]) {
      state.lunch.push((await seedSlot(page, space.id, screen.id, day, {
        label: "Lunch", start_time: "11:00:00", end_time: "14:00:00", total_price: 80,
      })).id);
    }
    for (const day of [1, 2, 3, 4, 5, 6, 7]) {
      state.evenings.push((await seedSlot(page, space.id, screen.id, day, {
        label: "Evenings", start_time: "17:00:00", end_time: "20:00:00", total_price: 100,
      })).id);
    }
    state.spaceId = space.id;
    state.screenId = screen.id;
  });

  // Switch the screen off again so the next run has room on the broadcaster's plan.
  test.afterAll(async ({ browser }) => {
    if (!state.screenId) return;
    const page = await browser.newPage();
    await loginAs(page, BROADCASTER.email, BROADCASTER.password);
    await page.request.patch(`${API}/api/spaces/${state.spaceId}/screens/${state.screenId}`, {
      headers: { "Content-Type": "application/json", "X-CSRF-Token": await csrf(page) },
      data: JSON.stringify({ is_active: false }),
    });
    await page.close();
  });

  test("2. Advertiser books both time slots and the broadcaster approves", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    const campaign = await seedCampaign(page, { name: `E2E Cancel Campaign ${Date.now()}`, end_date: weekWindow(14)[1] });
    await activateCampaign(page, campaign.id);

    const [start, end] = weekWindow(3);
    const slots = [...state.lunch.map(id => ({ slot_id: id, play_count: 12 })), ...state.evenings.map(id => ({ slot_id: id, play_count: 6 }))];
    const created = await page.request.post(`${API}/api/bookings`, {
      headers: { "X-CSRF-Token": await csrf(page) },
      multipart: {
        campaign_id: String(campaign.id),
        space_id: String(state.spaceId),
        start_date: start,
        end_date: end,
        slots: JSON.stringify(slots),
        asset: {
          name: "test-creative.jpg",
          mimeType: "image/jpeg",
          buffer: fs.readFileSync(path.join(import.meta.dirname, "fixtures", "test-creative.jpg")),
        },
      },
    });
    expect(created.ok(), `creating the booking: ${await created.text()}`).toBeTruthy();
    state.bookingId = (await created.json()).data.id;

    await loginAs(page, BROADCASTER.email, BROADCASTER.password);
    const accepted = await page.request.patch(`${API}/api/bookings/${state.bookingId}/status`, {
      headers: { "Content-Type": "application/json", "X-CSRF-Token": await csrf(page) },
      data: JSON.stringify({ status: "accepted" }),
    });
    expect(accepted.ok(), `approving: ${await accepted.text()}`).toBeTruthy();
  });

  test("3. Cancel sheet shows no fee inside the free window", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await page.goto(`/bookings/${state.bookingId}`);
    await expect(page.getByText(/^scheduled$/i).first()).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: /^cancel booking$/i }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/approved this less than 6 hours ago/i)).toBeVisible({ timeout: 10_000 });
    await expect(sheet.getByText("Cancellation fee")).toBeVisible();
    await sheet.getByRole("button", { name: /^keep booking$/i }).click();
    await expect(sheet).toBeHidden();
  });

  test("4. Pause ads on Lunch, then resume", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await page.goto(`/bookings/${state.bookingId}`);

    await page.getByRole("button", { name: "Lunch time slot actions" }).click();
    await page.getByRole("menuitem", { name: /pause ads/i }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/pause ads on lunch\?/i)).toBeVisible();
    await expect(sheet.getByText(/you keep paying \$9\.60 a day/i)).toBeVisible();
    await sheet.getByRole("button", { name: /^pause ads$/i }).click();

    await expect(page.getByText("Ads paused on Lunch")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/still paying \$9\.60 a day/i)).toBeVisible();
    let statuses = await slotStatuses(page);
    expect(state.lunch.every(id => statuses[id] === "held")).toBe(true);
    expect(state.evenings.every(id => statuses[id] === "approved")).toBe(true);

    await page.getByRole("button", { name: /^resume ads$/i }).click();
    await expect(page.getByText("Ads resumed on Lunch")).toBeVisible({ timeout: 10_000 });
    statuses = await slotStatuses(page);
    expect(state.lunch.every(id => statuses[id] === "approved")).toBe(true);
  });

  test("5. Release Evenings while Lunch stays booked", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await page.goto(`/bookings/${state.bookingId}`);

    await page.getByRole("button", { name: "Evenings time slot actions" }).click();
    await page.getByRole("menuitem", { name: /release slot/i }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/release evenings\?/i)).toBeVisible();
    await expect(sheet.getByText(/lunch stays booked/i)).toBeVisible();
    await expect(sheet.getByText("Back to your balance")).toBeVisible({ timeout: 10_000 });
    await sheet.getByRole("button", { name: /^release slot$/i }).click();

    await expect(page.getByText("Evenings released")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/^released$/i).first()).toBeVisible();
    const statuses = await slotStatuses(page);
    expect(state.evenings.every(id => statuses[id] === "released")).toBe(true);
    expect(state.lunch.every(id => statuses[id] === "approved")).toBe(true);
  });

  test("6. A fee that went up stops the cancel, then the cancel goes through", async ({ page }) => {
    await loginAs(page, ADVERTISER.email, ADVERTISER.password);
    await page.goto(`/bookings/${state.bookingId}`);

    // The first confirm answers like the backend does when the fee went up since the preview.
    let sentFee: unknown;
    await page.route(`**/api/bookings/${state.bookingId}/status`, async route => {
      if (route.request().method() !== "PATCH") return route.fallback();
      sentFee = route.request().postDataJSON()?.expected_cancellation_fee;
      await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ success: false, error: CONFLICT }) });
    }, { times: 1 });

    await page.getByRole("button", { name: /^cancel booking$/i }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Back to your balance")).toBeVisible({ timeout: 10_000 });
    await sheet.getByRole("button", { name: /^cancel booking$/i }).click();

    await expect(page.getByText(CONFLICT)).toBeVisible({ timeout: 10_000 });
    await expect(sheet).toBeVisible();
    expect(typeof sentFee).toBe("number");
    expect((await (await page.request.get(`${API}/api/bookings/${state.bookingId}`)).json()).data.status).toBe("accepted");

    await sheet.getByRole("button", { name: /^cancel booking$/i }).click();
    await expect(page.getByText("Booking cancelled")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/this booking was cancelled/i)).toBeVisible();

    const booking = (await (await page.request.get(`${API}/api/bookings/${state.bookingId}`)).json()).data;
    expect(booking.status).toBe("cancelled");
    expect(booking.cancelled_with_fee).not.toBeNull();
  });

});
