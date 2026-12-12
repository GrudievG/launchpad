import { describe, expect, it } from "vitest";
import { newId, newPublicId } from "@/server/ids";

describe("ids", () => {
  it("ORG-AC-08: public ids are random 10-char nanoids", () => {
    const a = newPublicId();
    const b = newPublicId();
    expect(a).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(a).not.toBe(b);
  });

  it("ORG-AC-08: internal ids are UUID v7", () =>
    expect(newId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    ));
});
