import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

/**
 * Password hashing for admin accounts.
 *
 * Kept separate from `lib/auth` — which is `server-only` — so scripts that run
 * outside the Next runtime (the seed, any future CLI for resetting a password)
 * can use it without dragging the request-scoped session machinery in.
 *
 * scrypt from Node's own crypto rather than bcrypt: no native dependency, and
 * the parameters below are the current OWASP recommendation.
 */

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, KEY_LENGTH, PARAMS);
  return `scrypt$${PARAMS.N}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, cost, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !cost || !saltHex || !hashHex) return false;

  const derived = await scrypt(password, Buffer.from(saltHex, "hex"), KEY_LENGTH, {
    ...PARAMS,
    N: Number(cost),
  });
  const expected = Buffer.from(hashHex, "hex");

  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}
