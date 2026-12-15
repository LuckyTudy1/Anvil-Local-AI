/**
 * Keep the head and tail of a long text, dropping whole lines from the
 * middle (or characters, when the text is a few very long lines). Models need the start (headers, first error) and the end (summary,
 * final error) far more than the middle of a long log.
 */
export function truncateMiddle(text: string, maxChars: number, hint = ''): string {
  if (text.length <= maxChars) return text;
  const lines = text.split('\n');
  const headBudget = Math.floor(maxChars * 0.6);
  const tailBudget = maxChars - headBudget;
  const head: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > headBudget) break;
    head.push(line);
    used += line.length + 1;
  }
  const tail: string[] = [];
  used = 0;
  for (let i = lines.length - 1; i >= head.length; i--) {
    const line = lines[i]!;
    if (used + line.length + 1 > tailBudget) break;
    tail.unshift(line);
    used += line.length + 1;
  }
  const kept =
    head.reduce((n, l) => n + l.length + 1, 0) + tail.reduce((n, l) => n + l.length + 1, 0);
  if (kept < maxChars / 2) {
    // Very long lines (minified code, JSON on one line): whole-line cutting
    // would drop nearly everything, so cut characters instead.
    const omittedChars = text.length - headBudget - tailBudget;
    const note = `[... ${omittedChars} characters omitted${hint ? `; ${hint}` : ''} ...]`;
    return `${text.slice(0, headBudget)}\n${note}\n${text.slice(text.length - tailBudget)}`;
  }
  const omitted = lines.length - head.length - tail.length;
  const note = `[... ${omitted} line${omitted === 1 ? '' : 's'} omitted${hint ? `; ${hint}` : ''} ...]`;
  return [...head, note, ...tail].join('\n');
}

/** Deterministic JSON for fingerprints: object keys sorted. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}
