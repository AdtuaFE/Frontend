import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "./api";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe("a 401 response", () => {
  const location = { href: "/here" };

  beforeEach(() => {
    location.href = "/here";
    vi.stubGlobal("window", { location });
    vi.stubGlobal("document", { cookie: "" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("from signing in keeps the page and passes on the server's message", async () => {
    respond(401, { success: false, error: "Invalid email or password" });
    const err = await api.post("/api/signin", {}).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, message: "Invalid email or password" });
    expect(location.href).toBe("/here");
  });

  it("from anything else goes to sign-in, because the session has ended", async () => {
    respond(401, { error: "Token expired." });
    await expect(api.get("/api/bookings")).rejects.toMatchObject({ status: 401 });
    expect(location.href).toBe("/signin");
  });
});
