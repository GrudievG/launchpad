import { afterEach, describe, expect, it } from "vitest";
import { sendEvent, setJobSenderForTests } from "@/server/adapters/jobs";
import { inngestClientOptions } from "@/server/adapters/jobs/client";
import type { ServerEnv } from "@/lib/env";

afterEach(() => setJobSenderForTests(null));

describe("inngestClientOptions", () => {
  const keys = { INNGEST_EVENT_KEY: "evt", INNGEST_SIGNING_KEY: "sig" };

  it("uses the git branch as the Inngest branch environment on previews", () => {
    const o = inngestClientOptions({
      ...keys,
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feat/m1.2-public-board",
    } as ServerEnv);
    expect(o).toMatchObject({
      id: "launchpad",
      eventKey: "evt",
      signingKey: "sig",
      isDev: false,
      env: "feat/m1.2-public-board",
    });
  });

  it("sets no environment override in production", () => {
    const o = inngestClientOptions({
      ...keys,
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "main",
    } as ServerEnv);
    expect(o.env).toBeUndefined();
  });

  it("enables dev mode only with INNGEST_DEV=1", () => {
    expect(inngestClientOptions({ INNGEST_DEV: "1" } as ServerEnv).isDev).toBe(
      true,
    );
    expect(inngestClientOptions({} as ServerEnv).isDev).toBe(false);
  });
});

describe("sendEvent", () => {
  it("sends { id, name, data } through the test override", async () => {
    const sent: unknown[] = [];
    setJobSenderForTests(async (e) => {
      sent.push(e);
    });
    const data = {
      organizationId: "o",
      targetType: "post",
      targetId: "p",
      version: "1",
    } as const;
    await sendEvent("moderation/recheck.requested", data, {
      id: "recheck:post:p:1",
    });
    expect(sent).toEqual([
      { id: "recheck:post:p:1", name: "moderation/recheck.requested", data },
    ]);
  });
});
