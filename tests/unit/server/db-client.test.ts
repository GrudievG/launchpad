import { afterEach, describe, expect, it, vi } from "vitest";

// client.ts attaches the pool to Vercel Fluid compute only when running on Vercel
// (design §4.4); off Vercel the wrapped pool trips Cache Components' prerender check.
const state = vi.hoisted(() => ({
  vercelEnv: undefined as string | undefined,
}));

vi.mock("@vercel/functions", () => ({ attachDatabasePool: vi.fn() }));
vi.mock("@/lib/env", () => ({
  env: {
    DATABASE_URL: "postgres://test:test@localhost:5433/unit",
    get VERCEL_ENV() {
      return state.vercelEnv;
    },
  },
}));

async function loadClient() {
  vi.resetModules();
  const { attachDatabasePool } = await import("@vercel/functions");
  const { pool } = await import("@/server/db/client");
  return { attach: vi.mocked(attachDatabasePool), pool };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("db client", () => {
  it("attaches the pool when running on Vercel", async () => {
    state.vercelEnv = "production";
    const { attach, pool } = await loadClient();
    expect(attach).toHaveBeenCalledExactlyOnceWith(pool);
    await pool.end();
  });

  it("does not attach the pool off Vercel", async () => {
    state.vercelEnv = undefined;
    const { attach, pool } = await loadClient();
    expect(attach).not.toHaveBeenCalled();
    await pool.end();
  });
});
