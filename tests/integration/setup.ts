import { afterAll, beforeEach } from "vitest";
import { pool } from "@/server/db/client";
import { resetDb } from "./helpers/db";

// Every integration test starts from empty tables.
beforeEach(resetDb);
afterAll(() => pool.end());
