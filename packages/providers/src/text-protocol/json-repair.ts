/**
 * Lenient JSON parsing for model output. Small models produce "almost JSON":
 * trailing commas, single quotes, unquoted keys, Python literals, literal
 * newlines inside strings, comments, prose or fences around the value, and
 * missing closing brackets at the end of a truncated reply. One pass over the
 * characters rewrites those into strict JSON; anything still unparseable
 * returns undefined so the caller can report a precise error to the model.
 */

const LITERALS: Record<string, string> = {
  true: 'true',
  false: 'false',
  null: 'null',
  True: 'true',
  False: 'false',
  None: 'null',
  undefined: 'null',
};

function stripTrailingComma(out: string): string {
  return out.replace(/,\s*$/, '');
}

/** Parse `text` as JSON, repairing common model mistakes. */
export function parseLenientJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    // Fall through to repair.
  }
  const start = trimmed.search(/[{[]/);
  if (start === -1) return undefined;
  const s = trimmed.slice(start);

  let out = '';
  const stack: string[] = [];
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quote !== null) {
      if (c === '\\') {
        const next = s[i + 1];
        if (next === undefined) break;
        // \' is not a valid JSON escape; inside a single-quoted string it means '.
        out += next === "'" ? "'" : c + next;
        i++;
      } else if (c === quote) {
        out += '"';
        quote = null;
      } else if (c === '"') {
        out += '\\"';
      } else if (c === '\n') {
        out += '\\n';
      } else if (c === '\r') {
        out += '\\r';
      } else if (c === '\t') {
        out += '\\t';
      } else {
        out += c;
      }
      continue;
    }

    if (c === '"' || c === "'") {
      quote = c;
      out += '"';
    } else if (c === '{' || c === '[') {
      stack.push(c === '{' ? '}' : ']');
      out += c;
    } else if (c === '}' || c === ']') {
      out = stripTrailingComma(out);
      stack.pop();
      out += c;
      if (stack.length === 0) break; // ignore anything after the first complete value
    } else if (c === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') i++;
    } else if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      i = end === -1 ? s.length : end + 1;
    } else if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < s.length && /[\w$-]/.test(s[j]!)) j++;
      const word = s.slice(i, j);
      const rest = s.slice(j).trimStart();
      if (rest.startsWith(':')) out += JSON.stringify(word);
      else out += LITERALS[word] ?? JSON.stringify(word);
      i = j - 1;
    } else {
      out += c;
    }
  }

  if (quote !== null) out += '"';
  while (stack.length > 0) {
    out = stripTrailingComma(out);
    out += stack.pop();
  }
  try {
    return JSON.parse(out) as unknown;
  } catch {
    return undefined;
  }
}
