/**
 * Locating a search block in a file (DESIGN.md §7, D-008).
 *
 * A cascade of strategies, each tolerating one more kind of whitespace drift.
 * The first strategy that finds exactly one match wins; a strategy that finds
 * several reports the ambiguity instead of guessing. Nothing here tolerates
 * differences in actual tokens: when the text is not found, the error shows
 * the closest region of the file so the model can copy the real text.
 *
 * All inputs are LF-normalised by the caller.
 */

export type MatchStrategy =
  'exact' | 'trailing-whitespace' | 'indentation' | 'blank-lines' | 'line-number-prefixes';

export interface Match {
  /** Character offsets of the matched region in the file. */
  start: number;
  end: number;
  /** Replacement text, re-indented when the strategy requires it. */
  replacement: string;
  strategy: MatchStrategy;
}

export type MatchOutcome =
  { ok: true; match: Match } | { ok: false; kind: 'not_found' | 'ambiguous'; message: string };

interface LineIndex {
  lines: string[];
  /** Character offset where each line starts. */
  offsets: number[];
}

function indexLines(text: string): LineIndex {
  const lines = text.split('\n');
  const offsets: number[] = [];
  let pos = 0;
  for (const line of lines) {
    offsets.push(pos);
    pos += line.length + 1;
  }
  return { lines, offsets };
}

function trimBlankEdges(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]!.trim() === '') start++;
  while (end > start && lines[end - 1]!.trim() === '') end--;
  return lines.slice(start, end);
}

function leadingWhitespace(line: string): string {
  return /^[ \t]*/.exec(line)![0];
}

function firstNonBlank(lines: readonly string[]): string | undefined {
  return lines.find((l) => l.trim() !== '');
}

/**
 * Shift the replacement's indentation by the difference between how the
 * search block was indented and how the matched file text is indented.
 */
export function reindent(replace: string, searchLines: string[], matchedLines: string[]): string {
  const s = leadingWhitespace(firstNonBlank(searchLines) ?? '');
  const c = leadingWhitespace(firstNonBlank(matchedLines) ?? '');
  if (s === c) return replace;
  return replace
    .split('\n')
    .map((line) => {
      if (line.trim() === '') return line;
      if (c.startsWith(s)) return c.slice(s.length) + line;
      if (s.startsWith(c)) {
        const extra = s.slice(c.length);
        return line.startsWith(extra) ? line.slice(extra.length) : line.trimStart();
      }
      // Tabs vs spaces: swap the search's base indent for the file's.
      return line.startsWith(s) ? c + line.slice(s.length) : line;
    })
    .join('\n');
}

type LineEq = (fileLine: string, searchLine: string) => boolean;

/** All windows where the search lines match consecutive file lines under `eq`. */
function windowsMatching(file: LineIndex, search: string[], eq: LineEq): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  if (search.length === 0) return found;
  for (let i = 0; i + search.length <= file.lines.length; i++) {
    let ok = true;
    for (let j = 0; j < search.length; j++) {
      if (!eq(file.lines[i + j]!, search[j]!)) {
        ok = false;
        break;
      }
    }
    if (ok) found.push([i, i + search.length]);
  }
  return found;
}

/** Windows matching the non-blank search lines in order, skipping blank file lines. */
function windowsIgnoringBlankLines(file: LineIndex, search: string[]): Array<[number, number]> {
  const wanted = search.filter((l) => l.trim() !== '').map((l) => l.trim());
  const found: Array<[number, number]> = [];
  if (wanted.length === 0) return found;
  for (let i = 0; i < file.lines.length; i++) {
    if (file.lines[i]!.trim() !== wanted[0]) continue;
    let k = 1;
    let j = i + 1;
    for (; j < file.lines.length && k < wanted.length; j++) {
      const line = file.lines[j]!.trim();
      if (line === '') continue;
      if (line !== wanted[k]) break;
      k++;
    }
    if (k === wanted.length) found.push([i, j]);
  }
  return found;
}

function lineRangeText(start: number, end: number): string {
  return end - start === 1 ? `line ${start + 1}` : `lines ${start + 1}-${end}`;
}

function windowToMatch(
  file: LineIndex,
  content: string,
  [from, to]: [number, number],
  replacement: string,
  strategy: MatchStrategy,
): Match {
  const start = file.offsets[from]!;
  const lastLine = to - 1;
  const end = file.offsets[lastLine]! + file.lines[lastLine]!.length;
  return { start, end: Math.min(end, content.length), replacement, strategy };
}

function ambiguous(windows: Array<[number, number]>, lines: readonly string[]): MatchOutcome {
  const where = windows
    .slice(0, 5)
    .map(([a, b]) => lineRangeText(a, b))
    .join(', ');
  return {
    ok: false,
    kind: 'ambiguous',
    message: `The search text matches ${windows.length} places (${where}). Include more surrounding lines in <search> so it matches exactly one place.${distinguishing(lines, windows)}`,
  };
}

/**
 * The nearest non-blank lines, above or below, that differ between the
 * matched places. When a file holds the same block twice (often a copy the
 * model made), a 7B keeps adding lines that are also identical; naming the
 * lines that tell the places apart gets it out of that loop.
 */
function distinguishing(lines: readonly string[], windows: Array<[number, number]>): string {
  if (windows.length > 3) return '';
  for (let distance = 1; distance <= 8; distance++) {
    for (const side of ['above', 'below'] as const) {
      const picks = windows.map(([from, to]) =>
        side === 'above' ? from - distance : to - 1 + distance,
      );
      if (picks.some((i) => i < 0 || i >= lines.length)) continue;
      const texts = picks.map((i) => lines[i]!.trim());
      if (texts.some((text) => text === '') || new Set(texts).size !== texts.length) continue;
      const parts = picks.map((i, k) => `line ${i + 1} is "${clip(texts[k]!)}"`);
      return ` The nearest lines that differ are ${side} them: ${parts.join('; ')}. Extend <search> ${side === 'above' ? 'up' : 'down'} to the line of the place you mean.`;
    }
  }
  return '';
}

function clip(text: string): string {
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

const LINE_NUMBER_PREFIX = /^\s*\d+(?:\t|: |\| |→ ?|\s{2,})/;

/**
 * Remove a read_file gutter ("12\tcode") that the model copied into a block.
 * Models often drop the gutter of the first line only, because they start
 * copying right after it, so that line may lack one if the others carry
 * consecutive line numbers (which ordinary code lines would not).
 */
function stripLineNumbers(text: string): string | undefined {
  const lines = text.split('\n');
  const nonBlank = lines.filter((l) => l.trim() !== '');
  if (nonBlank.length === 0) return undefined;
  if (!nonBlank.every((l) => LINE_NUMBER_PREFIX.test(l))) {
    // Only tried after the literal text failed to match, so one numbered
    // line after the first is enough evidence.
    const rest = nonBlank.slice(1);
    if (rest.length < 1 || LINE_NUMBER_PREFIX.test(nonBlank[0]!)) return undefined;
    if (!rest.every((l) => LINE_NUMBER_PREFIX.test(l))) return undefined;
    const numbers = rest.map((l) => Number(/\d+/.exec(l)![0]));
    if (!numbers.every((n, i) => i === 0 || n === numbers[i - 1]! + 1)) return undefined;
  }
  return lines.map((l) => l.replace(LINE_NUMBER_PREFIX, '')).join('\n');
}

/**
 * Strip a gutter from a replacement block once we know the model copied one
 * into the search block. Models renumber or restart the gutter as they write
 * new lines (8, 9, ... 27, then 10, 11 again), so the numbers need not be
 * consecutive: it is enough that most lines carry one.
 */
function stripReplacementGutter(text: string): string {
  const lines = text.split('\n');
  const nonBlank = lines.filter((l) => l.trim() !== '');
  const numbered = nonBlank.filter((l) => LINE_NUMBER_PREFIX.test(l)).length;
  // read_file's own gutter is "NN<tab>": strip that wherever it appears, and
  // the looser forms only when most lines carry one.
  const prefix = numbered * 2 >= nonBlank.length ? LINE_NUMBER_PREFIX : READ_FILE_GUTTER;
  return lines.map((l) => l.replace(prefix, '')).join('\n');
}

const READ_FILE_GUTTER = /^\s*\d+\t/;

/** Models sometimes write "\n" as two characters instead of a line break. */
function unescapeNewlines(text: string): string {
  return text.replace(/\\r\\n|\\n/g, '\n').replace(/\\t/g, '\t');
}

function locate(
  content: string,
  search: string,
  replace: string,
  prefixStripped: boolean,
): MatchOutcome | undefined {
  // 1. Exact substring.
  const first = content.indexOf(search);
  if (first !== -1 && search.length > 0) {
    const second = content.indexOf(search, first + 1);
    if (second === -1) {
      return {
        ok: true,
        match: {
          start: first,
          end: first + search.length,
          replacement: replace,
          strategy: prefixStripped ? 'line-number-prefixes' : 'exact',
        },
      };
    }
    const file = indexLines(content);
    const lineOf = (offset: number) => file.offsets.findLastIndex((o) => o <= offset);
    const positions: Array<[number, number]> = [];
    for (let at = first; at !== -1; at = content.indexOf(search, at + 1)) {
      const startLine = lineOf(at);
      positions.push([startLine, lineOf(at + search.length - 1) + 1]);
    }
    return ambiguous(positions, file.lines);
  }

  const file = indexLines(content);
  const searchLines = trimBlankEdges(search.split('\n'));
  const replaceLines = replace.split('\n');
  if (searchLines.length === 0) return undefined;
  // Keep the replacement aligned with the trimmed search: drop the same blank edges.
  const trimmedReplace = trimBlankEdges(replaceLines).join('\n');
  const tag = (s: MatchStrategy): MatchStrategy => (prefixStripped ? 'line-number-prefixes' : s);

  // 2. Trailing whitespace ignored.
  let windows = windowsMatching(file, searchLines, (a, b) => a.trimEnd() === b.trimEnd());
  if (windows.length === 1)
    return {
      ok: true,
      match: windowToMatch(file, content, windows[0]!, trimmedReplace, tag('trailing-whitespace')),
    };
  if (windows.length > 1) return ambiguous(windows, file.lines);

  // 3. Indentation ignored; the replacement is re-indented to fit.
  windows = windowsMatching(file, searchLines, (a, b) => a.trim() === b.trim());
  if (windows.length === 1) {
    const [from, to] = windows[0]!;
    const replacement = reindent(trimmedReplace, searchLines, file.lines.slice(from, to));
    return {
      ok: true,
      match: windowToMatch(file, content, windows[0]!, replacement, tag('indentation')),
    };
  }
  if (windows.length > 1) return ambiguous(windows, file.lines);

  // 4. Blank lines ignored.
  windows = windowsIgnoringBlankLines(file, searchLines);
  if (windows.length === 1) {
    const [from, to] = windows[0]!;
    const replacement = reindent(trimmedReplace, searchLines, file.lines.slice(from, to));
    return {
      ok: true,
      match: windowToMatch(file, content, windows[0]!, replacement, tag('blank-lines')),
    };
  }
  if (windows.length > 1) return ambiguous(windows, file.lines);
  return undefined;
}

/** Similarity in [0, 1] from shared character bigrams (Dice coefficient). */
export function similarity(a: string, b: string): number {
  const grams = (s: string) => {
    const out = new Map<string, number>();
    const t = s.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < t.length - 1; i++) {
      const g = t.slice(i, i + 2);
      out.set(g, (out.get(g) ?? 0) + 1);
    }
    return out;
  };
  const ga = grams(a);
  const gb = grams(b);
  let total = 0;
  for (const n of ga.values()) total += n;
  for (const n of gb.values()) total += n;
  if (total === 0) return a.trim() === b.trim() ? 1 : 0;
  let shared = 0;
  for (const [g, n] of ga) shared += Math.min(n, gb.get(g) ?? 0);
  return (2 * shared) / total;
}

/** The region of the file most similar to the search text, for error messages. */
export function closestRegion(
  content: string,
  search: string,
): { from: number; to: number; text: string; score: number } | undefined {
  const lines = content.split('\n');
  const searchLines = trimBlankEdges(search.split('\n'));
  const n = Math.max(1, searchLines.length);
  if (lines.length === 0) return undefined;
  const wanted = new Set(searchLines.map((l) => l.trim()).filter((l) => l !== ''));
  // Cheap pass: score windows by how many search lines they contain, keep the best few.
  const scored: Array<{ from: number; hits: number }> = [];
  for (let i = 0; i <= Math.max(0, lines.length - n); i++) {
    let hits = 0;
    for (let j = i; j < Math.min(lines.length, i + n); j++)
      if (wanted.has(lines[j]!.trim())) hits++;
    scored.push({ from: i, hits });
  }
  scored.sort((a, b) => b.hits - a.hits);
  const candidates = scored.slice(0, 40);
  // Also consider windows anchored on lines similar to the first search line.
  const firstLine = searchLines[0]?.trim() ?? '';
  if (firstLine !== '') {
    lines
      .map((l, i) => ({ i, s: similarity(l, firstLine) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 20)
      .forEach(({ i }) =>
        candidates.push({ from: Math.min(i, Math.max(0, lines.length - n)), hits: 0 }),
      );
  }
  let best: { from: number; to: number; text: string; score: number } | undefined;
  const target = searchLines.join('\n');
  for (const { from } of candidates) {
    const to = Math.min(lines.length, from + n);
    const text = lines.slice(from, to).join('\n');
    const score = similarity(text, target);
    if (!best || score > best.score) best = { from, to, text, score };
  }
  return best;
}

/**
 * Find where `search` occurs in `content`. On failure the message is written
 * for the model: what went wrong and what to do next.
 */
export function findMatch(content: string, search: string, replace: string): MatchOutcome {
  const outcome = findMatchOnce(content, search, replace);
  if (outcome.ok || !/\\n/.test(search)) return outcome;
  // Escaped line breaks ("\n" as two characters) in a block that has none,
  // or few, real ones. Real escapes in the file match literally above.
  const unescaped = unescapeNewlines(search);
  const retry = findMatchOnce(
    content,
    unescaped,
    replace.includes('\n') ? replace : unescapeNewlines(replace),
  );
  return retry.ok ? retry : outcome;
}

function findMatchOnce(content: string, search: string, replace: string): MatchOutcome {
  if (search.trim() === '') {
    return {
      ok: false,
      kind: 'not_found',
      message:
        'The search text is empty. To create a new file use write_file; to edit, copy the exact lines to change into <search>.',
    };
  }
  // Models copy the line-number gutter from read_file output into the search
  // block, the replacement, or both.
  const strippedSearch = stripLineNumbers(search);
  // A gutter in the replacement only, when the search text has none: strip it
  // rather than write numbers into the file. (A file whose lines really start
  // with numbers, like TSV data, has them in the search text too.)
  const directReplace =
    strippedSearch === undefined ? (stripLineNumbers(replace) ?? replace) : replace;
  const direct = locate(content, search, directReplace, false);
  if (direct) return direct;

  if (strippedSearch !== undefined) {
    const strippedReplace = stripReplacementGutter(replace);
    const viaStripped = locate(content, strippedSearch, strippedReplace, true);
    if (viaStripped) return viaStripped;
  }

  const closest = closestRegion(content, search);
  if (!closest || closest.score < 0.3) {
    return {
      ok: false,
      kind: 'not_found',
      message:
        'The search text was not found in the file, and nothing in the file looks similar. Read the file again and copy the exact lines you want to change.',
    };
  }
  return {
    ok: false,
    kind: 'not_found',
    message: [
      `The search text was not found. The closest match is ${lineRangeText(closest.from, closest.to)} (${Math.round(closest.score * 100)}% similar):`,
      closest.text,
      search.split('\n').some((l) => /^\s*\d+\t/.test(l))
        ? 'Your search text includes line numbers from read_file output. Leave the numbers out: copy only the code after them.'
        : 'Copy the exact current text into <search>, including indentation, and try again.',
    ].join('\n'),
  };
}
