import { describe, expect, it } from "vitest";
import { normalizeIndianMobile } from "@/lib/mobile";

describe("normalizeIndianMobile", () => {
  it("accepts a 10-digit mobile starting with 6-9", () => {
    expect(normalizeIndianMobile("9876543210")).toBe("9876543210");
    expect(normalizeIndianMobile("6123456789")).toBe("6123456789");
  });

  it("strips spaces, dashes, and a leading +91 or 0", () => {
    expect(normalizeIndianMobile("+91 98765-43210")).toBe("9876543210");
    expect(normalizeIndianMobile("09876543210")).toBe("9876543210");
    expect(normalizeIndianMobile("91-98765 43210")).toBe("9876543210");
  });

  it("rejects invalid numbers", () => {
    expect(normalizeIndianMobile("1234567890")).toBeNull();
    expect(normalizeIndianMobile("987654321")).toBeNull();
    expect(normalizeIndianMobile("abc")).toBeNull();
  });
});
