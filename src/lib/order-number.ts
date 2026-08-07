/**
 * Order-number format.
 *
 * Kept apart from `lib/references`, which generates them: generation needs
 * `node:crypto` and must stay on the server, but *parsing* and *validating* an
 * order number is wanted in the browser too — the sign-in form and the booking
 * wizard both check the shape as you type. Splitting the format from the
 * generator is what stops a client bundle reaching for Node's crypto module.
 */

/**
 * The alphabet excludes I, O, 0, 1, U and V — characters that get misread on a
 * phone call or mistyped from a printed invoice.
 */
export const REFERENCE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTWXYZ";

export const ORDER_NUMBER_PREFIX = "HLD";

const ORDER_NUMBER_PATTERN = new RegExp(`^${ORDER_NUMBER_PREFIX}-[${REFERENCE_ALPHABET}]{6}$`);

/** Uppercases and strips whitespace so "hld 4f82a1" still matches. */
export function normaliseOrderNumber(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidOrderNumber(value: string) {
  return ORDER_NUMBER_PATTERN.test(normaliseOrderNumber(value));
}
