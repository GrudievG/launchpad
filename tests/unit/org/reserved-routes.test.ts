import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS } from "@/server/org/slug";

function subdirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
}

const skipped = (n: string) =>
  n.startsWith("[") || n.startsWith("_") || n.startsWith("@");
const isGroup = (n: string) => n.startsWith("(") && n.endsWith(")");

function listFirstSegments(appDir: string): string[] {
  const out: string[] = [];
  for (const name of subdirs(appDir)) {
    if (isGroup(name)) {
      for (const inner of subdirs(path.join(appDir, name))) {
        if (!skipped(inner) && !isGroup(inner)) out.push(inner);
      }
    } else if (!skipped(name)) {
      out.push(name);
    }
  }
  return out;
}

describe("reserved routes", () => {
  it("ORG-AC-11: every first route segment under src/app is a reserved slug", () => {
    const segs = listFirstSegments(path.resolve("src/app"));
    expect(segs.length).toBeGreaterThan(0);
    for (const s of segs)
      expect(RESERVED_SLUGS, `route /${s} must be reserved`).toContain(s);
  });
});
