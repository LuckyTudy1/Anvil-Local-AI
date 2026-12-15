import { duplicatedDefinitions } from './definitions.js';
import type { Match } from './match.js';

export interface Absorbed {
  match: Match;
  /** How many lines after the match <replace> repeated. */
  lines: number;
  /** What would otherwise have been in the file twice, for the note. */
  what: string;
}

const MIN_LINES = 2;
const MAX_SKIPPED_BLANKS = 2;

/**
 * A small model often anchors on one line and then pastes the code after it
 * back into <replace>: search `test('median', () => {`, replace that line,
 * the rest of the median test, then the new test. Applied literally, the
 * file ends up with the median test's body twice. When <replace> repeats
 * two or more lines that follow the match, this extends the match over them
 * so the file keeps one copy.
 *
 * It applies in two cases:
 * - The anchored paste: <replace> starts with the matched lines, and the
 *   lines that follow them in the file come next in <replace> or close it,
 *   word for word.
 * - Anywhere else in <replace>, if the literal edit would define a name twice
 *   and the extended one would not.
 */
export function absorbRepeatedTail(content: string, match: Match): Absorbed | undefined {
  let rest = content.slice(match.end);
  let offset = match.end;
  if (rest.startsWith('\n')) {
    rest = rest.slice(1);
    offset += 1;
  } else if (match.end > 0 && content[match.end - 1] !== '\n') {
    return undefined; // the match ends mid-line
  }
  const after = rest.split('\n');
  const replacement = match.replacement.split('\n');
  const matched = content.slice(match.start, match.end).replace(/\n$/, '').split('\n');
  const anchored = matched.every((line, i) => replacement[i]?.trim() === line.trim());

  let best: { skip: number; length: number; at: number } | undefined;
  for (let skip = 0; skip <= MAX_SKIPPED_BLANKS && skip < after.length; skip++) {
    if (skip > 0 && after[skip - 1]!.trim() !== '') break;
    for (let i = 0; i < replacement.length; i++) {
      let length = 0;
      while (
        i + length < replacement.length &&
        skip + length < after.length &&
        replacement[i + length]!.trim() === after[skip + length]!.trim()
      ) {
        length++;
      }
      // Blank lines at the end of the run belong to what follows, not to the copy.
      while (length > 0 && after[skip + length - 1]!.trim() === '') length--;
      const solid = after.slice(skip, skip + length).filter((line) => line.trim() !== '').length;
      if (solid >= MIN_LINES && (!best || length > best.length)) best = { skip, length, at: i };
    }
  }
  if (!best) return undefined;

  const consumed = after.slice(0, best.skip + best.length).join('\n');
  const extended: Match = { ...match, end: offset + consumed.length };

  // The anchored paste: the copy comes right after the echoed search lines,
  // or closes <replace> (new code inserted between the anchor and the copy).
  const closes = replacement.slice(best.at + best.length).every((line) => line.trim() === '');
  if (anchored && (isRightAfter(replacement, matched.length, best.at) || closes)) {
    const names = duplicatedDefinitions(content, apply(content, match));
    return {
      match: extended,
      lines: best.length,
      what: names.length > 0 ? names.join(', ') : 'those lines',
    };
  }

  // Elsewhere, only when it removes a duplicate definition.
  const names = duplicatedDefinitions(content, apply(content, match));
  if (names.length === 0) return undefined;
  if (duplicatedDefinitions(content, apply(content, extended)).length >= names.length) {
    return undefined;
  }
  return { match: extended, lines: best.length, what: names.join(', ') };
}

/** Whether `at` is the first line after `count` echoed lines, allowing blank lines between. */
function isRightAfter(replacement: readonly string[], count: number, at: number): boolean {
  if (at < count) return false;
  return replacement.slice(count, at).every((line) => line.trim() === '');
}

function apply(content: string, match: Match): string {
  return content.slice(0, match.start) + match.replacement + content.slice(match.end);
}
