import { duplicatedDefinitions } from './definitions.js';
import type { Match } from './match.js';

export interface Absorbed {
  match: Match;
  /** How many lines after the match <replace> repeated. */
  lines: number;
  /** Definitions that would otherwise have been duplicated. */
  names: string[];
}

const MIN_LINES = 2;
const MAX_SKIPPED_BLANKS = 2;

/**
 * A small model often anchors on one line and then pastes the code after it
 * back into <replace>: search `/** Median *\/`, replace `/** Median *\/`, the
 * whole median function, then the new mode function. Applied literally, the
 * file ends up with median twice. When <replace> holds the lines that follow
 * the match and the literal edit would define something twice, this extends
 * the match over those lines so the file keeps one copy.
 */
export function absorbRepeatedTail(content: string, match: Match): Absorbed | undefined {
  const literal = apply(content, match);
  const names = duplicatedDefinitions(content, literal);
  if (names.length === 0) return undefined;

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

  let best: { skip: number; length: number } | undefined;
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
      if (solid >= MIN_LINES && (!best || length > best.length)) best = { skip, length };
    }
  }
  if (!best) return undefined;

  const consumed = after.slice(0, best.skip + best.length).join('\n');
  const extended: Match = { ...match, end: offset + consumed.length };
  // Keep the repair only if it actually removes the duplicate.
  if (duplicatedDefinitions(content, apply(content, extended)).length >= names.length) {
    return undefined;
  }
  return { match: extended, lines: best.length, names };
}

function apply(content: string, match: Match): string {
  return content.slice(0, match.start) + match.replacement + content.slice(match.end);
}
