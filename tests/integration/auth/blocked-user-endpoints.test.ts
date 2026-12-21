import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import { user } from "@/server/db/schema";
import { clearOutbox, post, signIn } from "../helpers/auth";

beforeEach(clearOutbox);

async function stored(id: string) {
  const [row] = await db
    .select({ name: user.name, image: user.image })
    .from(user)
    .where(eq(user.id, id));
  return row;
}

/**
 * Better Auth's `/update-user` would write `user.name` (shown on every
 * board) without moderation. setDisplayName is the only name writer, so
 * the endpoint is refused like the organization plugin's (MOD-AC-12).
 */
describe("user endpoints", () => {
  it("MOD-AC-12: /update-user cannot change the display name", async () => {
    const { cookies, user: me } = await signIn("namer@x.com");
    const before = await stored(me.id);

    const r = await auth.handler(
      post("/update-user", cookies, { name: "Buy cheap pills" }),
    );

    expect(r.status).toBe(404);
    expect(await stored(me.id)).toEqual(before);
  });

  it("MOD-AC-12: /update-user cannot change the avatar image either", async () => {
    const { cookies, user: me } = await signIn("imager@x.com");
    const before = await stored(me.id);

    const r = await auth.handler(
      post("/update-user", cookies, { image: "https://evil.example/x.png" }),
    );

    expect(r.status).toBe(404);
    expect(await stored(me.id)).toEqual(before);
  });
});
