import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { EmailTransport } from "./types";

// Per-process sequence: orders emails written within the same millisecond.
let sequence = 0;

export function fileTransport(dir: string): EmailTransport {
  return {
    async send(email) {
      // Zero-padded ms timestamp + sequence: lexical order == write order.
      // The random suffix only guarantees uniqueness across processes.
      const ts = String(Date.now()).padStart(15, "0");
      const seq = String(sequence++).padStart(10, "0");
      const name = `${ts}-${seq}-${randomBytes(4).toString("hex")}.json`;
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, name), JSON.stringify(email, null, 2));
    },
  };
}
