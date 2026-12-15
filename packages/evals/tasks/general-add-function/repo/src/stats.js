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
