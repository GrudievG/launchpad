import { describe, expect, it } from "vitest";
import { cleanText, text } from "@/lib/text";

describe("cleanText", () => {
  it("strips zero-width characters and BOM, then trims", () => {
    expect(cleanText("​ a ﻿")).toBe("a");
    expect(cleanText("a‌b‍c")).toBe("abc");
    expect(cleanText("​​​")).toBe("");
  });

  it("POST-EC-02: strips the word joiner (U+2060) and the soft hyphen (U+00AD)", () => {
    expect(cleanText("⁠⁠⁠")).toBe("");
    expect(cleanText("­­­")).toBe("");
    expect(cleanText(" a⁠b­c ")).toBe("abc");
    const title = text(3, 120, { min: "Use at least 3 characters." });
    expect(title.safeParse("a⁠­⁠b").success).toBe(false);
  });

  it("keeps inner whitespace and normal characters", () => {
    expect(cleanText("  Dark  mode ")).toBe("Dark  mode");
  });
});

describe("text()", () => {
  const title = text(3, 120, {
    min: "Use at least 3 characters.",
    max: "Too long.",
  });

  it("returns the cleaned value", () => {
    expect(title.parse("  Dark mode​ ")).toBe("Dark mode");
  });

  it("measures length after cleaning", () => {
    const r = title.safeParse("​ab​ ");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("Use at least 3 characters.");
  });

  it("rejects values over the maximum with the max message", () => {
    const r = title.safeParse("x".repeat(121));
    expect(r.error?.issues[0].message).toBe("Too long.");
  });

  it("allows an empty value when min is 0", () => {
    expect(text(0, 10, { max: "Too long." }).parse("   ")).toBe("");
  });
});
