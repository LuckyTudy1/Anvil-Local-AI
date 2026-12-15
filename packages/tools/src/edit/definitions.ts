/**
 * Small models often edit by searching for a whole function and replacing it
 * with only the new code, which silently deletes the old function. This
 * finds definitions that a search block contains and its replacement no
 * longer mentions, so the edit result can point it out.
 *
 * Line-based regexes cover the common languages; anything they miss is
 * simply not reported.
 */
const DEFINITIONS: RegExp[] = [
  // JavaScript / TypeScript
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
  /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*[=:]/,
  /^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/,
  // Python
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/,
  // Rust
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|trait|mod)\s+([A-Za-z_]\w*)/,
  // Go, GDScript, Swift
  /^\s*(?:static\s+)?func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
];

export function definedNames(text: string): string[] {
  const names: string[] = [];
  for (const line of text.split('\n')) {
    for (const pattern of DEFINITIONS) {
      const name = pattern.exec(line)?.[1];
      if (name && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** Names defined in `search` that `replace` no longer mentions at all. */
export function removedDefinitions(search: string, replace: string): string[] {
  return definedNames(search).filter((name) => {
    const escaped = name.replace(/[$]/g, '\\$');
    return !new RegExp(`(^|[^\\w$])${escaped}($|[^\\w$])`).test(replace);
  });
}

/** A one-line JavaScript/TypeScript import: `import a, { b, c as d } from 'x'`, `import * as e from 'x'`. */
const IMPORT = /^\s*import\s+(?:type\s+)?(.+?)\s+from\s+['"][^'"]+['"]/;

/** The local names a one-line import binds. */
export function importedNames(line: string): string[] {
  const clause = IMPORT.exec(line)?.[1];
  if (clause === undefined) return [];
  const names: string[] = [];
  const braces = /\{([^}]*)\}/.exec(clause);
  for (const part of braces?.[1]?.split(',') ?? []) {
    // `b as c` binds c; `type X` binds X.
    const name = /([A-Za-z_$][\w$]*)\s*$/.exec(part.trim())?.[1];
    if (name) names.push(name);
  }
  for (const part of clause.replace(/\{[^}]*\}/, '').split(',')) {
    const name = /^(?:\*\s+as\s+)?([A-Za-z_$][\w$]*)$/.exec(part.trim())?.[1];
    if (name) names.push(name);
  }
  return names;
}

/**
 * How many times each name is defined or imported. Bodiless declarations (TS
 * overloads, `fn f();`) are not counted. An import counts because importing
 * a name twice, or importing one and also defining it, is the same error in
 * JavaScript ("Identifier has already been declared"), and tree-sitter
 * parses both without complaint.
 */
function definitionCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of text.split('\n')) {
    const imported = importedNames(line);
    if (imported.length > 0) {
      for (const name of imported) counts.set(name, (counts.get(name) ?? 0) + 1);
      continue;
    }
    if (line.trimEnd().endsWith(';')) continue;
    for (const pattern of DEFINITIONS) {
      const name = pattern.exec(line)?.[1];
      if (name) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
        break;
      }
    }
  }
  return counts;
}

/**
 * Names an edit made defined more than once. Small models append code by
 * repeating the anchor text in <replace>, then repeat it again after the new
 * code, which duplicates the function they anchored on.
 */
export function duplicatedDefinitions(before: string, after: string): string[] {
  const old = definitionCounts(before);
  const duplicated: string[] = [];
  for (const [name, count] of definitionCounts(after)) {
    if (count >= 2 && count > (old.get(name) ?? 0)) duplicated.push(name);
  }
  return duplicated;
}
