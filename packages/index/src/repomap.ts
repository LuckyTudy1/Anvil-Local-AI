import type { SymbolDef } from './extract.js';
import type { IndexedFile, RepoIndex } from './repo-index.js';

/**
 * The repo map: a compact outline of the project's most important
 * definitions, sized to a token budget, so the model knows what exists and
 * where before it searches.
 *
 * Importance comes from the reference graph, as in Aider's repo map: file A
 * links to file B for every identifier A uses that B defines. PageRank over
 * that graph finds the files the rest of the code depends on, and each
 * definition is ranked by the rank flowing into it.
 */

export interface RepoMapOptions {
  /** Approximate size limit in tokens. */
  maxTokens: number;
  /** Files to centre the ranking on (mentioned, open or recently edited). */
  focusFiles?: string[];
  /** Identifiers to boost (e.g. words from the user's request). */
  focusIdentifiers?: string[];
}

export interface RankedDef extends SymbolDef {
  path: string;
  rank: number;
}

const CHARS_PER_TOKEN = 3.5;

function isDescriptive(name: string): boolean {
  if (name.length < 8) return false;
  return /[a-z][A-Z]/.test(name) || name.includes('_') || name.includes('-');
}

/**
 * PageRank with weighted edges. `outTotals` lets a node pass on less than all
 * of its rank: an edge carries weight / outTotal of it, and the rest restarts
 * like a dangling node's. Penalised edges (to private or test code) then stay
 * weak even when they are the only edges a file has.
 */
export function pageRank(
  nodes: readonly string[],
  edges: Map<string, Map<string, number>>,
  personalization?: Map<string, number>,
  iterations = 30,
  damping = 0.85,
  outTotals?: Map<string, number>,
): Map<string, number> {
  const n = nodes.length;
  if (n === 0) return new Map();
  const base = new Map<string, number>();
  const personalTotal = personalization
    ? [...personalization.values()].reduce((a, b) => a + b, 0)
    : 0;
  for (const node of nodes) {
    base.set(node, personalTotal > 0 ? (personalization!.get(node) ?? 0) / personalTotal : 1 / n);
  }
  const outWeight = new Map<string, number>();
  for (const [from, targets] of edges) {
    const sum = [...targets.values()].reduce((a, b) => a + b, 0);
    outWeight.set(from, Math.max(sum, outTotals?.get(from) ?? 0));
  }
  let rank = new Map(base);
  for (let iter = 0; iter < iterations; iter++) {
    const next = new Map<string, number>();
    let dangling = 0;
    for (const node of nodes) {
      const total = outWeight.get(node);
      if (!total) {
        dangling += rank.get(node) ?? 0;
        continue;
      }
      // The share of rank this node does not pass along its edges.
      let passed = 0;
      for (const weight of edges.get(node)?.values() ?? []) passed += weight;
      dangling += (rank.get(node) ?? 0) * (1 - passed / total);
    }
    for (const node of nodes) {
      next.set(node, (1 - damping) * base.get(node)! + damping * dangling * base.get(node)!);
    }
    for (const [from, targets] of edges) {
      const total = outWeight.get(from)!;
      const share = (rank.get(from) ?? 0) * damping;
      for (const [to, weight] of targets) {
        next.set(to, (next.get(to) ?? 0) + (share * weight) / total);
      }
    }
    rank = next;
  }
  return rank;
}

const TEST_PATH =
  /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[a-z]+$|_test\.go$|(^|\/)test_[^/]*\.py$/;
const ESM_LANGUAGES = new Set(['typescript', 'tsx', 'javascript']);

/**
 * How much a definition can matter to code elsewhere. References are matched
 * by name only, so without this a private `set()` method collects every
 * `map.set()` call in the project.
 */
function definitionWeight(def: SymbolDef, file: IndexedFile, usesExports: boolean): number {
  let weight = 1;
  // Tests are rarely what a task needs; their paths are still listed.
  if (TEST_PATH.test(file.rel)) weight *= 0.05;
  // Names other files cannot use: whatever references them elsewhere is a
  // different thing with the same name.
  if (/^(private|protected)\b/.test(def.signature) || def.name.startsWith('#')) weight *= 0.02;
  // In a module with exports, an unexported top-level name is file-private.
  if (usesExports && !def.container && !/^export\b/.test(def.signature)) weight *= 0.02;
  // Short lowercase member names (get, set, push, text) collide with library methods.
  if (def.container && /^[a-z]{1,6}$/.test(def.name)) weight *= 0.1;
  return weight;
}

export function rankDefinitions(
  files: readonly IndexedFile[],
  options: RepoMapOptions,
): RankedDef[] {
  const focusIds = new Set(options.focusIdentifiers ?? []);
  const definers = new Map<string, string[]>();
  const defWeight = new Map<string, number>(); // `${path}\0${name}` -> best weight
  for (const file of files) {
    const usesExports =
      ESM_LANGUAGES.has(file.language) && file.defs.some((d) => /^export\b/.test(d.signature));
    for (const def of file.defs) {
      const list = definers.get(def.name) ?? [];
      if (!list.includes(file.rel)) list.push(file.rel);
      definers.set(def.name, list);
      const key = `${file.rel}\0${def.name}`;
      const weight = definitionWeight(def, file, usesExports);
      defWeight.set(key, Math.max(defWeight.get(key) ?? 0, weight));
    }
  }

  // Edges: referencing file -> defining file, weighted per identifier.
  const edges = new Map<string, Map<string, number>>();
  const rawOut = new Map<string, number>(); // out-weight before definition weights
  const identEdges = new Map<string, Map<string, number>>(); // `${from}\0${to}` -> ident -> weight
  for (const file of files) {
    for (const [ident, count] of file.refs) {
      const targets = definers.get(ident);
      if (!targets) continue;
      let mul = 1;
      if (focusIds.has(ident)) mul *= 10;
      if (isDescriptive(ident)) mul *= 10;
      if (ident.startsWith('_')) mul *= 0.1;
      if (targets.length > 5) mul *= 0.1; // common names like `get` say little
      // References are every identifier with the name, so short plain words
      // (text, type, model) are mostly local variables, not uses of the definition.
      if (/^[a-z]{1,6}$/.test(ident)) mul *= 0.3;
      const base = (mul * Math.sqrt(count)) / targets.length;
      for (const target of targets) {
        if (target === file.rel) continue;
        rawOut.set(file.rel, (rawOut.get(file.rel) ?? 0) + base);
        const weight = base * (defWeight.get(`${target}\0${ident}`) ?? 1);
        const out = edges.get(file.rel) ?? new Map<string, number>();
        out.set(target, (out.get(target) ?? 0) + weight);
        edges.set(file.rel, out);
        const key = `${file.rel}\0${target}`;
        const perIdent = identEdges.get(key) ?? new Map<string, number>();
        perIdent.set(ident, (perIdent.get(ident) ?? 0) + weight);
        identEdges.set(key, perIdent);
      }
    }
  }

  const nodes = files.map((f) => f.rel);
  // Focus files may be given as full paths or as a trailing part ("edit_file.ts").
  const wanted = (options.focusFiles ?? []).map((f) => f.replace(/\\/g, '/').replace(/^\.\//, ''));
  const focus = new Set(nodes.filter((n) => wanted.some((f) => n === f || n.endsWith(`/${f}`))));
  const personalization =
    focus.size > 0 ? new Map(nodes.map((n) => [n, focus.has(n) ? 1 : 0.002])) : undefined;
  const fileRank = pageRank(nodes, edges, personalization, 30, 0.85, rawOut);

  // Rank flowing along each edge is credited to the identifiers it came through.
  const defRank = new Map<string, number>(); // `${path}\0${name}`
  for (const [from, targets] of edges) {
    const total = Math.max(
      [...targets.values()].reduce((a, b) => a + b, 0),
      rawOut.get(from) ?? 0,
    );
    const fromRank = fileRank.get(from) ?? 0;
    for (const [to] of targets) {
      for (const [ident, weight] of identEdges.get(`${from}\0${to}`) ?? []) {
        const key = `${to}\0${ident}`;
        defRank.set(key, (defRank.get(key) ?? 0) + (fromRank * weight) / total);
      }
    }
  }

  const ranked: RankedDef[] = [];
  for (const file of files) {
    const own = fileRank.get(file.rel) ?? 0;
    for (const def of file.defs) {
      // Unreferenced definitions still get a little of their file's rank,
      // so entry points and new code are not invisible.
      const key = `${file.rel}\0${def.name}`;
      let rank = (defRank.get(key) ?? 0) + own * 0.05 * (defWeight.get(key) ?? 1);
      if (focus.has(file.rel)) rank *= 2;
      ranked.push({ ...def, path: file.rel, rank });
    }
  }
  // Names the user mentioned lead the map even if nothing references them.
  if (focusIds.size > 0) {
    const top = ranked.reduce((max, d) => Math.max(max, d.rank), 0);
    for (const def of ranked) if (focusIds.has(def.name)) def.rank += top;
  }
  return ranked.sort((a, b) => b.rank - a.rank || a.path.localeCompare(b.path) || a.line - b.line);
}

function defLine(def: RankedDef): string {
  return `  ${String(def.line).padStart(4)}│ ${def.signature}`;
}

function render(selected: Map<string, RankedDef[]>, fileOrder: string[]): string {
  const blocks: string[] = [];
  for (const path of fileOrder) {
    const defs = selected.get(path);
    if (!defs) continue;
    const lines = [...defs].sort((a, b) => a.line - b.line).map(defLine);
    blocks.push(`${path}:\n${lines.join('\n')}`);
  }
  return blocks.join('\n');
}

/**
 * Render the map within the budget: the highest-ranked definitions, grouped
 * by file (files in rank order, definitions in line order), followed by the
 * paths of other source files while room remains.
 */
export function buildRepoMap(index: RepoIndex, options: RepoMapOptions): string {
  const files = index.indexedFiles();
  if (files.length === 0) return '';
  const maxChars = Math.floor(options.maxTokens * CHARS_PER_TOKEN);
  const ranked = rankDefinitions(files, options);

  // Lengths add up independently of order, so select incrementally and
  // render once (re-rendering per candidate is quadratic on large repos).
  const selected = new Map<string, RankedDef[]>();
  const fileOrder: string[] = [];
  let length = 0;
  for (const def of ranked) {
    const lineLength = 1 + defLine(def).length;
    const list = selected.get(def.path);
    const cost = list
      ? lineLength
      : def.path.length + 1 + lineLength + (fileOrder.length > 0 ? 1 : 0);
    if (length + cost > maxChars) {
      // Keep trying smaller entries only while there is meaningful room left.
      if (maxChars - length < 60) break;
      continue;
    }
    length += cost;
    if (list) list.push(def);
    else {
      selected.set(def.path, [def]);
      fileOrder.push(def.path);
    }
  }
  let text = render(selected, fileOrder);

  // Mention remaining source files by path if there is room: knowing a file
  // exists is useful even without its symbols.
  const shown = new Set(fileOrder);
  const others = index
    .sourcePaths()
    .filter((p) => !shown.has(p))
    .sort();
  if (others.length > 0) {
    let tail = '';
    let listed = 0;
    for (const path of others) {
      const line = `${path}\n`;
      if (text.length + tail.length + line.length + 40 > maxChars) break;
      tail += line;
      listed++;
    }
    if (listed > 0) {
      const more = others.length - listed;
      text += `\n${tail.trimEnd()}${more > 0 ? `\n(${more} more source files)` : ''}`;
    } else if (text.length + 30 < maxChars) {
      text += `\n(${others.length} more source files)`;
    }
  }
  return text.trim();
}
