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
    this.windows = new Map();
  }

  /** Record a call for `key`; true if it is allowed. */
  allow(key) {
    const window = Math.floor(this.now() / this.windowMs);
    const entry = this.windows.get(key);
    if (!entry || entry.window !== window) {
      this.windows.set(key, { window, count: 1 });
      return true;
    }
    if (entry.count >= this.limit) return false;
    entry.count++;
    return true;
  }
}
