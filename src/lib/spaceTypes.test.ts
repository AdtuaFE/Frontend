import { describe, expect, it } from "vitest";
import { inchesLabel, parseInches, specErrors } from "./spaceTypes";

describe("screen size", () => {
  it("is saved in a form the size filter reads back", () => {
    expect(inchesLabel("55")).toBe('55"');
    expect(parseInches(inchesLabel("55"))).toBe(55);
    expect(parseInches(inchesLabel("31.5"))).toBe(31.5);
    expect(inchesLabel(" ")).toBeUndefined();
  });

  it("is read from older free-text labels only when they give inches", () => {
    expect(parseInches("55 in")).toBe(55);
    expect(parseInches("55-inch")).toBe(55);
    expect(parseInches("16:9 landscape")).toBeNull();
    expect(parseInches(null)).toBeNull();
  });
});

describe("specErrors", () => {
  const ok = { displayType: "lcd", widthPx: "1920", heightPx: "1080", sizeInches: "55" };

  it("accepts a full description, and one without resolution or size", () => {
    expect(specErrors(ok)).toEqual({});
    expect(specErrors({ ...ok, widthPx: "", heightPx: "", sizeInches: "" })).toEqual({});
  });

  it("refuses a display type that can't play ads", () => {
    expect(specErrors({ ...ok, displayType: "static" })).toHaveProperty("displayType");
    expect(specErrors({ ...ok, displayType: "" })).toHaveProperty("displayType");
  });

  it("asks for both sides of the resolution, in whole pixels", () => {
    expect(specErrors({ ...ok, heightPx: "" })).toEqual({ heightPx: "Enter both the width and the height" });
    expect(specErrors({ ...ok, widthPx: "19.5" })).toHaveProperty("widthPx");
    expect(specErrors({ ...ok, sizeInches: "0" })).toHaveProperty("sizeInches");
  });
});
