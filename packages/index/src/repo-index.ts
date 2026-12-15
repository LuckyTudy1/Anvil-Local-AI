import { readFile, stat } from 'node:fs/promises';
import { walk } from '@anvil/tools';
import { extractSymbols, type FileSymbols, type SymbolDef } from './extract.js';
import { languageFor } from './languages.js';

/**
 * Symbols for every source file in a project, extracted with tree-sitter and
 * kept in memory. Files are re-parsed only when their size or mtime changes,
 * so refreshing after the agent edits a few files is cheap.
 */

export interface IndexedFile extends FileSymbols {
  rel: string;
  language: string;
  mtimeMs: number;
  size: number;
}

export interface SymbolMatch extends SymbolDef {
  path: string;
}

export interface IndexOptions {
  /** Skip files larger than this (generated or minified code). */
  maxFileBytes?: number;
  /** Stop after this many source files (very large repos). */
  maxFiles?: number;
  signal?: AbortSignal;
}

export class RepoIndex {
  private readonly files = new Map<string, IndexedFile>();
  /** Source files seen in the last refresh, including skipped ones. */
  private allPaths: string[] = [];
  truncated = false;

  constructor(readonly root: string) {}

  /** Walk the project and (re)index changed files. Returns how many were parsed. */
  async refresh(options: IndexOptions = {}): Promise<number> {
    const maxBytes = options.maxFileBytes ?? 256 * 1024;
    const maxFiles = options.maxFiles ?? 5000;
    const seen = new Set<string>();
    const paths: string[] = [];
    let parsed = 0;
    this.truncated = false;

    for await (const entry of walk({
      root: this.root,
      start: this.root,
      ...(options.signal ? { signal: options.signal } : {}),
    })) {
      if (entry.isDir) continue;
      const spec = languageFor(entry.rel);
      if (!spec) continue;
      if (seen.size >= maxFiles) {
        this.truncated = true;
        break;
      }
      seen.add(entry.rel);
      paths.push(entry.rel);
      let info;
      try {
        info = await stat(entry.path);
      } catch {
        continue;
      }
      if (info.size > maxBytes) {
        this.files.delete(entry.rel);
        continue;
      }
      const cached = this.files.get(entry.rel);
      if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) continue;
      try {
        const source = await readFile(entry.path, 'utf8');
        const symbols = await extractSymbols(source, spec);
        this.files.set(entry.rel, {
          rel: entry.rel,
          language: spec.id,
          mtimeMs: info.mtimeMs,
          size: info.size,
          ...symbols,
        });
        parsed++;
      } catch {
        // A file that fails to parse is left out of the map, not fatal.
        this.files.delete(entry.rel);
      }
    }
    for (const rel of [...this.files.keys()]) if (!seen.has(rel)) this.files.delete(rel);
    this.allPaths = paths;
    return parsed;
  }

  get size(): number {
    return this.files.size;
  }

  file(rel: string): IndexedFile | undefined {
    return this.files.get(rel);
  }

  indexedFiles(): IndexedFile[] {
    return [...this.files.values()];
  }

  /** Every source file path, including those too large to index. */
  sourcePaths(): string[] {
    return [...this.allPaths];
  }

  /**
   * Find definitions by name: exact matches first, then case-insensitive,
   * then substring matches (models often half-remember names).
   */
  findSymbol(query: string, limit = 20): SymbolMatch[] {
    const q = query.trim();
    const qualified = q.includes('.') ? q.split('.') : undefined;
    const name = qualified ? qualified.at(-1)! : q;
    const container = qualified ? qualified.at(-2) : undefined;
    const lower = name.toLowerCase();
    const exact: SymbolMatch[] = [];
    const caseless: SymbolMatch[] = [];
    const partial: SymbolMatch[] = [];
    for (const file of this.files.values()) {
      for (const def of file.defs) {
        if (container && def.container !== container) continue;
        const match = { ...def, path: file.rel };
        if (def.name === name) exact.push(match);
        else if (def.name.toLowerCase() === lower) caseless.push(match);
        else if (lower.length >= 3 && def.name.toLowerCase().includes(lower)) partial.push(match);
      }
    }
    const byPath = (a: SymbolMatch, b: SymbolMatch) =>
      a.path.localeCompare(b.path) || a.line - b.line;
    return [...exact.sort(byPath), ...caseless.sort(byPath), ...partial.sort(byPath)].slice(
      0,
      limit,
    );
  }

  /** Files that reference a name, with counts, most first. */
  findReferences(name: string, limit = 30): Array<{ path: string; count: number }> {
    const out: Array<{ path: string; count: number }> = [];
    for (const file of this.files.values()) {
      const count = file.refs.get(name);
      if (count) out.push({ path: file.rel, count });
    }
    return out.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path)).slice(0, limit);
  }
}
