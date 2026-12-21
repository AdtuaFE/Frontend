import { describe, expect, it } from "vitest";
import { passwordProblem } from "./passwordRules";

describe("passwordProblem", () => {
  it("accepts what the backend accepts", () => {
    expect(passwordProblem("Summer2026")).toBeNull();
    expect(passwordProblem("a1@$!%*#?&")).toBeNull();
  });

  it("names the first rule a password breaks", () => {
    expect(passwordProblem("abc12")).toBe("Use 8 to 72 characters.");
    expect(passwordProblem("a1".repeat(37))).toBe("Use 8 to 72 characters.");
    expect(passwordProblem("onlyletters")).toBe("Use at least one letter and one number.");
    expect(passwordProblem("12345678")).toBe("Use at least one letter and one number.");
    expect(passwordProblem("spaces 123")).toBe("Use only letters, numbers and @$!%*#?&.");
  });
});
