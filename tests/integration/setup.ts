import { afterAll, afterEach, beforeEach } from "vitest";
import { setRateLimiterForTests } from "@/server/adapters/rate-limit";
import { createMemoryLimiter } from "@/server/adapters/rate-limit/memory";
import { pool } from "@/server/db/client";
import { resetDb } from "./helpers/db";

// Every integration test starts from empty tables.
beforeEach(resetDb);

// The memory limiter is module-level state: every test gets a fresh one so
// magic-link limits never leak between tests.
beforeEach(() => setRateLimiterForTests(createMemoryLimiter()));
afterEach(() => setRateLimiterForTests(null));

afterAll(() => pool.end());
