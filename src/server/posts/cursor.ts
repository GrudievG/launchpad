import { z } from "zod";

// Keyset cursor for the board (POST-AC-02). `createdAt` is Postgres' own text
// form of the timestamptz (microsecond precision), so a cursor never loses
// precision against rows created with defaultNow().

export type Sort = "top" | "new";

export type Cursor =
  | { sort: "top"; voteCount: number; createdAt: string; id: string }
  | { sort: "new"; createdAt: string; id: string };

// Postgres timestamptz text, e.g. "2026-12-20 10:00:00.123456+00".
const timestamp = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/,
  );

const wire = z.discriminatedUnion("s", [
  z.object({
    s: z.literal("top"),
    v: z.number().int().nonnegative(),
    c: timestamp,
    i: z.uuid(),
  }),
  z.object({ s: z.literal("new"), c: timestamp, i: z.uuid() }),
]);

export function encodeCursor(c: Cursor): string {
  const w =
    c.sort === "top"
      ? { s: c.sort, v: c.voteCount, c: c.createdAt, i: c.id }
      : { s: c.sort, c: c.createdAt, i: c.id };
  return Buffer.from(JSON.stringify(w)).toString("base64url");
}

/** Null for anything malformed or for a cursor of another sort. */
export function decodeCursor(s: string, sort: Sort): Cursor | null {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const r = wire.safeParse(json);
  if (!r.success || r.data.s !== sort) return null;
  const w = r.data;
  return w.s === "top"
    ? { sort: "top", voteCount: w.v, createdAt: w.c, id: w.i }
    : { sort: "new", createdAt: w.c, id: w.i };
}
