import { customAlphabet } from "nanoid";
import { v7 as uuidv7 } from "uuid";

const PUBLIC_ID_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Internal primary key: UUID v7 (time-ordered). */
export function newId(): string {
  return uuidv7();
}

/** Public URL id: random 10-char nanoid, alphabet 0-9A-Za-z (ORG-AC-08). */
export const newPublicId: () => string = customAlphabet(PUBLIC_ID_ALPHABET, 10);
