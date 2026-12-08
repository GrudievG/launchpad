import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Email } from "./types";

/** Test/E2E helper: emails written by the file transport, oldest first. */
export async function readOutbox(dir: string): Promise<Email[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const files = names.filter((n) => n.endsWith(".json")).sort();
  return Promise.all(
    files.map(
      async (n) => JSON.parse(await readFile(join(dir, n), "utf8")) as Email,
    ),
  );
}

export async function latestEmailTo(
  dir: string,
  to: string,
): Promise<Email | null> {
  const all = await readOutbox(dir);
  return all.findLast((e) => e.to === to) ?? null;
}
