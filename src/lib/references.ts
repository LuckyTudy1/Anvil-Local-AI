import { randomBytes, randomInt } from "node:crypto";

/**
 * Reference generation.
 *
 * Order numbers are shown to clients, quoted over the phone, and used as a
 * secondary authentication factor when signing in — so they must be
 * unguessable, not merely unique. Every generator here draws from
 * `crypto.randomBytes`, never `Math.random`.
 *
 * The alphabet excludes I, O, 0, 1, U and V: characters that are misread on a
 * phone call or mistyped from a printed invoice.
 */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTWXYZ";

function randomToken(length: number) {
  // Rejection sampling keeps the distribution uniform across the alphabet.
  const out: string[] = [];
  while (out.length < length) {
    const bytes = randomBytes(length * 2);
    for (const byte of bytes) {
      if (out.length === length) break;
      if (byte >= 256 - (256 % ALPHABET.length)) continue;
      out.push(ALPHABET[byte % ALPHABET.length]!);
    }
  }
  return out.join("");
}

/** Client order number — the primary public identifier. e.g. HLD-4F82A1 */
export function generateOrderNumber() {
  return `HLD-${randomToken(6)}`;
}

/** Project reference, derived from the client's order number. HLD-4F82A1-P1 */
export function generateProjectReference(orderNumber: string, index: number) {
  return `${orderNumber}-P${index}`;
}

/** Appointment reference. e.g. HLD-4F82A1-D1 (Discovery), -R1 (Review) */
export function generateAppointmentReference(orderNumber: string, code: string, index: number) {
  return `${orderNumber}-${code}${index}`;
}

/** Invoice reference — sequential-looking but random, so volume isn't leaked. */
export function generateInvoiceReference(year: number) {
  return `INV-${year}-${randomToken(5)}`;
}

export function generateHostingReference() {
  return `HST-${randomToken(5)}`;
}

export function generateChangeReference() {
  return `CHG-${randomToken(5)}`;
}

/** Six-digit sign-in code emailed to clients. Digits only — easy to retype. */
export function generateLoginCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

const ORDER_NUMBER_PATTERN = new RegExp(`^HLD-[${ALPHABET}]{6}$`);

export function isValidOrderNumber(value: string) {
  return ORDER_NUMBER_PATTERN.test(value.trim().toUpperCase());
}

export function normaliseOrderNumber(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Generates a reference and retries on collision. Collisions are astronomically
 * unlikely (30^6 ≈ 729M) but a duplicate order number would be a data
 * corruption bug, so we verify rather than assume.
 */
export async function uniqueReference(
  generate: () => string,
  exists: (candidate: string) => Promise<boolean>,
  maxAttempts = 8,
) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generate();
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error("Unable to generate a unique reference after several attempts");
}
