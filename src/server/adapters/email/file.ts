import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { EmailTransport } from "./types";

export function fileTransport(dir: string): EmailTransport {
  return {
    async send(email) {
      await mkdir(dir, { recursive: true });
      // Zero-padded timestamp keeps lexical order == chronological order.
      const name = `${String(Date.now()).padStart(15, "0")}-${randomBytes(4).toString("hex")}.json`;
      await writeFile(join(dir, name), JSON.stringify(email, null, 2));
    },
  };
}
