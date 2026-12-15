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
