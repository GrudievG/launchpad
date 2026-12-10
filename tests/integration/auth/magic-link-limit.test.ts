import { beforeEach, describe, expect, it } from "vitest";
import { readOutbox } from "@/server/adapters/email";
import { setRateLimiterForTests } from "@/server/adapters/rate-limit";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import { verification } from "@/server/db/schema";
import { clearOutbox, outboxDir, requestMagicLink } from "../helpers/auth";

beforeEach(clearOutbox);

async function mailsTo(email: string) {
  return (await readOutbox(outboxDir())).filter((m) => m.to === email);
}

describe("magic link rate limits", () => {
  it("AUTH-EC-06: the 4th request for the same email within 15 min is refused and sends no email", async () => {
    for (let i = 0; i < 3; i++) {
      const r = await requestMagicLink("a@x.com", { ip: `1.1.1.${i}` });
      expect(r.status).toBe(200);
    }
    const r = await requestMagicLink("a@x.com", { ip: "1.1.1.9" });
    expect(r.status).toBe(429);
    expect(await r.json()).toMatchObject({
      code: "RATE_LIMITED",
      message: "Too many requests, try again later.",
    });
    expect(await mailsTo("a@x.com")).toHaveLength(3);
    expect(await db.select().from(verification)).toHaveLength(3);
  });

  it("AUTH-EC-06: the 11th request from one IP within an hour is refused", async () => {
    for (let i = 0; i < 10; i++) {
      const r = await requestMagicLink(`u${i}@x.com`, { ip: "2.2.2.2" });
      expect(r.status).toBe(200);
    }
    const r = await requestMagicLink("u10@x.com", { ip: "2.2.2.2" });
    expect(r.status).toBe(429);
    expect(await mailsTo("u10@x.com")).toHaveLength(0);
    // another IP is unaffected
    expect(
      (await requestMagicLink("u10@x.com", { ip: "2.2.2.3" })).status,
    ).toBe(200);
  });

  it("AUTH-EC-07: limiter unavailable → request refused, no email", async () => {
    setRateLimiterForTests({
      limit: async () => {
        throw new Error("down");
      },
    });
    const r = await requestMagicLink("a@x.com");
    expect(r.status).toBe(429);
    expect((await r.json()).code).toBe("RATE_LIMITED");
    expect(await readOutbox(outboxDir())).toHaveLength(0);
    expect(await db.select().from(verification)).toHaveLength(0);
  });

  it("Review focus 1: case/whitespace variants share one email bucket", async () => {
    const variants = ["a@x.com", " A@X.com", "a@X.COM ", "  a@x.com"];
    const statuses: number[] = [];
    for (const [i, v] of variants.entries())
      statuses.push((await requestMagicLink(v, { ip: `3.3.3.${i}` })).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(await mailsTo("a@x.com")).toHaveLength(3);
  });

  it("Review focus 3: a request without x-forwarded-for is limited under the 'unknown' IP key", async () => {
    for (let i = 0; i < 10; i++)
      expect((await requestMagicLink(`n${i}@x.com`)).status).toBe(200);
    expect((await requestMagicLink("n10@x.com")).status).toBe(429);
  });

  it("uses the first x-forwarded-for entry as the client IP", async () => {
    for (let i = 0; i < 10; i++)
      expect(
        (
          await requestMagicLink(`p${i}@x.com`, {
            ip: ` 4.4.4.4 , 10.0.0.${i}`,
          })
        ).status,
      ).toBe(200);
    expect(
      (await requestMagicLink("p10@x.com", { ip: "4.4.4.4, 10.9.9.9" }))
        .status,
    ).toBe(429);
  });

  it("Better Auth's built-in limiter does not override the spec for this path", () => {
    const rules = auth.options.rateLimit?.customRules ?? {};
    expect(rules["/sign-in/magic-link"]).toBe(false);
  });
});
