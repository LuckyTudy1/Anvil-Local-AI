/**
 * Fixed-window rate limiter: at most `limit` calls per key in each window of
 * `windowMs` milliseconds. Windows start at multiples of windowMs.
 */
export class RateLimiter {
  /**
   * @param {number} limit
   * @param {number} windowMs
   * @param {() => number} now current time in milliseconds (injectable for tests)
   */
  constructor(limit, windowMs, now = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Record a call for `key`; true if it is allowed. */
  allow(key) {
    throw new Error('not implemented');
  }
}
