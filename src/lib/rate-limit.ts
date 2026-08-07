/**
 * In-process fixed-window rate limiting.
 *
 * Deliberately simple and deliberately local: this protects a single studio's
 * booking form from a script, not a global API from a botnet. On a multi-region
 * deployment each instance keeps its own counters, which loosens the effective
 * limit — acceptable here, and the honest alternative (Redis) would be a
 * dependency and a running cost for a problem this site does not have yet.
 *
 * If that changes, swap the Map for a Redis INCR with the same signature.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/** Stops the Map growing without bound on a long-running process. */
function sweep(now: number) {
  if (buckets.size < 5_000) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export type RateLimitResult = { ok: boolean; remaining: number; resetAt: number };

export function checkRateLimit(
  key: string,
  { max, windowMs }: { max: number; windowMs: number },
): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { ok: true, remaining: max - 1, resetAt };
  }

  bucket.count += 1;
  return {
    ok: bucket.count <= max,
    remaining: Math.max(0, max - bucket.count),
    resetAt: bucket.resetAt,
  };
}

/** Used after a successful sign-in so a legitimate user isn't left throttled. */
export function resetRateLimit(key: string) {
  buckets.delete(key);
}
