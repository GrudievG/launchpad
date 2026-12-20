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

// Next.js metadata files. Generated ones (icon.tsx) are served at /icon; static
// ones (icon.svg) keep their extension, but are listed too so replacing one
// with a generated file can't slip through. Numbered variants like icon1.png.
const METADATA_FILE =
  /^(icon|apple-icon|opengraph-image|twitter-image)\d*\.[a-z]+$/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);
}

/** Metadata route names at the app root, incl. the root of route groups. */
function listRootMetadataRoutes(appDir: string): string[] {
  const dirs = [
    appDir,
    ...subdirs(appDir)
      .filter(isGroup)
      .map((g) => path.join(appDir, g)),
  ];
  return dirs.flatMap((d) =>
    files(d)
      .map((f) => METADATA_FILE.exec(f)?.[1])
      .filter((n): n is string => n !== undefined),
  );
}

describe("reserved routes", () => {
  it("ORG-AC-11: every first route segment under src/app is a reserved slug", () => {
    const segs = listFirstSegments(path.resolve("src/app"));
    expect(segs.length).toBeGreaterThan(0);
    for (const s of segs)
      expect(RESERVED_SLUGS, `route /${s} must be reserved`).toContain(s);
  });

  it("ORG-AC-11: every root metadata route under src/app is a reserved slug", () => {
    for (const s of listRootMetadataRoutes(path.resolve("src/app")))
      expect(RESERVED_SLUGS, `metadata route /${s} must be reserved`).toContain(
        s,
      );
  });

  it("ORG-AC-11: the metadata file pattern strips extension and number", () => {
    const names = [
      "icon.svg",
      "apple-icon.png",
      "icon1.png",
      "opengraph-image.tsx",
      "favicon.ico",
      "robots.ts",
      "iconic.png",
    ].map((f) => METADATA_FILE.exec(f)?.[1]);
    expect(names).toEqual([
      "icon",
      "apple-icon",
      "icon",
      "opengraph-image",
      undefined,
      undefined,
      undefined,
    ]);
  });
});
