import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import ignore, { type Ignore } from 'ignore';

/**
 * Directory walker that honours .gitignore files (nested ones included) the
 * way git does, plus a short list of directories that are never useful to a
 * model even in projects without a .gitignore.
 */

export const ALWAYS_SKIP = new Set([
  '.git',
  'node_modules',
  '__pycache__',
  '.venv',
  'venv',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.cache',
  '.godot',
  '.pytest_cache',
  '.mypy_cache',
  '.anvil',
]);

export interface WalkEntry {
  /** Absolute path. */
  path: string;
  /** Project-relative path with forward slashes. */
  rel: string;
  isDir: boolean;
  /** Depth below the walk's start directory (children of start are 1). */
  depth: number;
}

interface Matcher {
  /** Project-relative directory the .gitignore lives in ('' for the root). */
  base: string;
  ig: Ignore;
}

const toPosix = (p: string) => p.split(sep).join('/');

async function loadGitignore(dir: string, base: string): Promise<Matcher | undefined> {
  try {
    const text = await readFile(join(dir, '.gitignore'), 'utf8');
    return { base, ig: ignore().add(text) };
  } catch {
    return undefined;
  }
}

function ignoredBy(matchers: readonly Matcher[], rel: string, isDir: boolean): boolean {
  let ignored = false;
  for (const { base, ig } of matchers) {
    if (base !== '' && !rel.startsWith(`${base}/`)) continue;
    const local = base === '' ? rel : rel.slice(base.length + 1);
    const result = ig.test(isDir ? `${local}/` : local);
    if (result.ignored) ignored = true;
    else if (result.unignored) ignored = false;
  }
  return ignored;
}

export interface WalkOptions {
  root: string;
  /** Absolute directory to start from (inside root). */
  start: string;
  maxDepth?: number;
  signal?: AbortSignal;
}

/** Depth-first walk in sorted order (directories and files interleaved by name). */
export async function* walk(options: WalkOptions): AsyncGenerator<WalkEntry> {
  const { root, start, maxDepth = Infinity, signal } = options;
  // Load .gitignore files from the root down to the start directory.
  const matchers: Matcher[] = [];
  const startRel = toPosix(relative(root, start));
  const segments = startRel === '' ? [] : startRel.split('/');
  for (let i = 0; i <= segments.length; i++) {
    const base = segments.slice(0, i).join('/');
    const matcher = await loadGitignore(join(root, ...segments.slice(0, i)), base);
    if (matcher) matchers.push(matcher);
  }

  async function* visit(dir: string, depth: number, active: Matcher[]): AsyncGenerator<WalkEntry> {
    if (signal?.aborted) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (signal?.aborted) return;
      const isDir = entry.isDirectory();
      if (isDir && ALWAYS_SKIP.has(entry.name)) continue;
      if (!isDir && !entry.isFile() && !entry.isSymbolicLink()) continue;
      const path = join(dir, entry.name);
      const rel = toPosix(relative(root, path));
      if (ignoredBy(active, rel, isDir)) continue;
      yield { path, rel, isDir, depth };
      if (isDir && depth < maxDepth) {
        const nested = await loadGitignore(path, rel);
        yield* visit(path, depth + 1, nested ? [...active, nested] : active);
      }
    }
  }

  yield* visit(start, 1, matchers);
}
