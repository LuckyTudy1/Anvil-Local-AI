import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildRepoMap, pageRank, rankDefinitions, RepoIndex } from '../src/index.js';

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'anvil-index-'));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

const FILES = {
  'src/util/dates.ts':
    'export function formatDate(d: Date): string {\n  return d.toISOString();\n}\n\nexport function unusedHelper() {}\n',
  'src/orders.ts':
    "import { formatDate } from './util/dates';\nexport class OrderService {\n  label(d: Date) { return formatDate(d); }\n}\n",
  'src/invoices.ts':
    "import { formatDate } from './util/dates';\nexport function renderInvoice(d: Date) {\n  return formatDate(d);\n}\n",
  'src/main.ts':
    "import { OrderService } from './orders';\nimport { renderInvoice } from './invoices';\nexport function main() {\n  new OrderService().label(new Date());\n  renderInvoice(new Date());\n}\n",
  'scripts/build.py': 'def build():\n    pass\n',
  'node_modules/dep/index.js': 'export function ignored() {}\n',
  'README.md': '# not code\n',
};

describe('RepoIndex', () => {
  it('indexes source files, skips ignored folders and finds symbols', async () => {
    const index = new RepoIndex(await project(FILES));
    expect(await index.refresh()).toBe(5);
    expect(index.size).toBe(5);
    expect(index.findSymbol('formatDate')).toMatchObject([
      { path: 'src/util/dates.ts', line: 1, kind: 'function' },
    ]);
    expect(index.findSymbol('formatdate')[0]?.name).toBe('formatDate'); // case-insensitive
    expect(index.findSymbol('Invoice').map((m) => m.name)).toEqual(['renderInvoice']); // partial
    expect(index.findSymbol('OrderService.label')).toMatchObject([{ container: 'OrderService' }]);
    expect(index.findReferences('formatDate').map((r) => r.path)).toEqual([
      'src/invoices.ts',
      'src/orders.ts',
    ]);
    expect(index.findSymbol('ignored')).toEqual([]);
  });

  it('re-parses only changed files', async () => {
    const root = await project(FILES);
    const index = new RepoIndex(root);
    await index.refresh();
    expect(await index.refresh()).toBe(0);
    await new Promise((r) => setTimeout(r, 20));
    await writeFile(join(root, 'src/main.ts'), 'export function main2() {}\n');
    expect(await index.refresh()).toBe(1);
    expect(index.findSymbol('main2')).toHaveLength(1);
  });
});

describe('repo map', () => {
  it('ranks widely used definitions first', async () => {
    const index = new RepoIndex(await project(FILES));
    await index.refresh();
    const ranked = rankDefinitions(index.indexedFiles(), { maxTokens: 1000 });
    expect(ranked[0]).toMatchObject({ name: 'formatDate', path: 'src/util/dates.ts' });
    const names = ranked.map((d) => d.name);
    expect(names.indexOf('formatDate')).toBeLessThan(names.indexOf('unusedHelper'));
  });

  it('renders signatures with line numbers within the budget', async () => {
    const index = new RepoIndex(await project(FILES));
    await index.refresh();
    const map = buildRepoMap(index, { maxTokens: 1000 });
    expect(
      map.startsWith('src/util/dates.ts:\n     1│ export function formatDate(d: Date): string {'),
    ).toBe(true);
    expect(map).toContain('src/main.ts:');
    expect(map).toContain('scripts/build.py:\n     1│ def build():');

    const tiny = buildRepoMap(index, { maxTokens: 30 });
    expect(tiny.length).toBeLessThanOrEqual(30 * 3.5);
    expect(tiny).toContain('formatDate');
  });

  it('centres on focus files and identifiers', async () => {
    const index = new RepoIndex(await project(FILES));
    await index.refresh();
    const ranked = rankDefinitions(index.indexedFiles(), {
      maxTokens: 1000,
      focusIdentifiers: ['build'],
    });
    expect(ranked[0]!.name).toBe('build');
  });

  it('does not credit private, unexported or test definitions with same-named uses elsewhere', async () => {
    const users = Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [
        `src/user${i}.ts`,
        `import { loadSettings } from './settings';\nexport function f${i}(text: string) {\n  const cache = new Map();\n  cache.set(text, loadSettings());\n  return text;\n}\n`,
      ]),
    );
    const index = new RepoIndex(
      await project({
        ...users,
        'src/settings.ts': 'export function loadSettings() {\n  return {};\n}\n',
        'src/store.ts':
          'export class Store {\n  private set(key: string) {}\n}\nfunction helperOnlyHere() {}\n',
        'test/util.test.ts': 'const text = (s: string) => s;\n',
      }),
    );
    await index.refresh();
    const ranked = rankDefinitions(index.indexedFiles(), { maxTokens: 1000 });
    expect(ranked[0]).toMatchObject({ name: 'loadSettings', path: 'src/settings.ts' });
    const rankOf = (name: string) => ranked.find((d) => d.name === name)!.rank;
    expect(rankOf('set')).toBeLessThan(rankOf('loadSettings') / 10);
    expect(rankOf('text')).toBeLessThan(rankOf('loadSettings') / 10);
  });

  it('computes PageRank that sums to one', () => {
    const edges = new Map([
      ['a', new Map([['c', 1]])],
      ['b', new Map([['c', 1]])],
    ]);
    const rank = pageRank(['a', 'b', 'c'], edges);
    const total = [...rank.values()].reduce((x, y) => x + y, 0);
    expect(total).toBeCloseTo(1, 5);
    expect(rank.get('c')!).toBeGreaterThan(rank.get('a')!);
  });
});
