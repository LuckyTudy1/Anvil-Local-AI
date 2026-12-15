/** Arithmetic mean of a non-empty array of numbers. */
export function mean(values) {
  if (values.length === 0) throw new Error('mean of empty array');
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Median of a non-empty array of numbers. */
export function median(values) {
  if (values.length === 0) throw new Error('median of empty array');
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}
/** Most frequent value; the smallest one on ties. */
export function mode(values) {
  if (values.length === 0) throw new Error('mode of empty array');
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best;
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount || (c === bestCount && v < best)) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}
