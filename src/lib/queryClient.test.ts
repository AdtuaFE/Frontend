import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { retryRequest } from "./queryClient";

describe("retryRequest", () => {
  it("doesn't ask again for something that isn't there or isn't yours", () => {
    for (const status of [400, 403, 404, 409]) expect(retryRequest(0, new ApiError("no", status))).toBe(false);
  });

  it("tries server and network errors three more times", () => {
    for (const err of [new ApiError("down", 500), new ApiError("busy", 503), new TypeError("Failed to fetch")]) {
      expect([0, 1, 2, 3].map(n => retryRequest(n, err))).toEqual([true, true, true, false]);
    }
  });
});
