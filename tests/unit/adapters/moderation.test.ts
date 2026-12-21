import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { classify, setClassifierForTests } from "@/server/adapters/moderation";
import { fakeClassifier } from "@/server/adapters/moderation/fake";
import { openAIClassifier } from "@/server/adapters/moderation/openai";
import { ModerationUnavailableError } from "@/server/adapters/moderation/types";

const URL = "https://api.openai.com/v1/moderations";
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  setClassifierForTests(null);
});
afterAll(() => server.close());

const request = { timeoutMs: 2000, phase: "request" } as const;
const job = { timeoutMs: 2000, phase: "job" } as const;

describe("openai classifier", () => {
  it("MOD-AC-09: openai classify posts the text to /v1/moderations with model omni-moderation-latest and maps flagged/categories/category_scores", async () => {
    let seen: { auth: string | null; body: unknown } | null = null;
    server.use(
      http.post(URL, async ({ request: req }) => {
        seen = {
          auth: req.headers.get("authorization"),
          body: await req.json(),
        };
        return HttpResponse.json({
          id: "modr-1",
          model: "omni-moderation-latest",
          results: [
            {
              flagged: true,
              categories: { harassment: true, violence: false },
              category_scores: { harassment: 0.91, violence: 0.02 },
            },
          ],
        });
      }),
    );

    const result = await openAIClassifier("sk-test").classify(
      "some text",
      request,
    );

    expect(seen).toEqual({
      auth: "Bearer sk-test",
      body: { model: "omni-moderation-latest", input: "some text" },
    });
    expect(result).toEqual({
      flagged: true,
      categories: { harassment: true, violence: false },
      scores: { harassment: 0.91, violence: 0.02 },
    });
  });

  it.each([
    ["429", () => HttpResponse.json({ error: "rate" }, { status: 429 })],
    ["500", () => HttpResponse.json({ error: "boom" }, { status: 500 })],
    ["non-JSON", () => new HttpResponse("<html>oops</html>", { status: 200 })],
    ["a missing results[0]", () => HttpResponse.json({ results: [] })],
  ])(
    "openai classify throws ModerationUnavailableError on %s",
    async (_, respond) => {
      server.use(http.post(URL, respond));
      await expect(
        openAIClassifier("sk-test").classify("x", request),
      ).rejects.toBeInstanceOf(ModerationUnavailableError);
    },
  );

  it("openai classify throws ModerationUnavailableError after timeoutMs", async () => {
    server.use(
      http.post(URL, async () => {
        await delay(50);
        return HttpResponse.json({
          results: [{ flagged: false, categories: {}, category_scores: {} }],
        });
      }),
    );
    await expect(
      openAIClassifier("sk-test").classify("x", {
        timeoutMs: 10,
        phase: "job",
      }),
    ).rejects.toBeInstanceOf(ModerationUnavailableError);
  });

  it("a network error becomes ModerationUnavailableError with the cause", async () => {
    server.use(http.post(URL, () => HttpResponse.error()));
    const err = await openAIClassifier("sk-test")
      .classify("x", request)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModerationUnavailableError);
    expect((err as ModerationUnavailableError).cause).toBeDefined();
  });
});

describe("fake classifier", () => {
  it('fake: "[[fake:flag]]" → flagged; "[[fake:timeout]]" throws in phase request and is clean in phase job; other text clean', async () => {
    const flagged = await fakeClassifier.classify("bad [[fake:flag]]", request);
    expect(flagged.flagged).toBe(true);

    await expect(
      fakeClassifier.classify("slow [[fake:timeout]]", request),
    ).rejects.toBeInstanceOf(ModerationUnavailableError);
    expect(
      (await fakeClassifier.classify("slow [[fake:timeout]]", job)).flagged,
    ).toBe(false);

    expect(await fakeClassifier.classify("hello", request)).toEqual({
      flagged: false,
      categories: {},
      scores: {},
    });
  });
});

describe("classify", () => {
  it("uses MODERATION_PROVIDER (fake in tests) and honours the test override", async () => {
    expect((await classify("x [[fake:flag]]", request)).flagged).toBe(true);
    setClassifierForTests({
      classify: async () => ({ flagged: true, categories: {}, scores: {} }),
    });
    expect((await classify("hello", request)).flagged).toBe(true);
  });
});
