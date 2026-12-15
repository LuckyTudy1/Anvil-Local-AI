import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  ConfigSchema,
  isToolAction,
  Sandbox,
  type AnyTool,
  type ToolContext,
  type ToolResult,
} from '@anvil/core';
import { describe, expect, it } from 'vitest';
import { fileOutlineTool, findSymbolTool, RepoIndex } from '../src/index.js';

async function setup(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'anvil-index-tools-'));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  const sandbox = await Sandbox.create(root);
  const ctx: ToolContext = {
    root: sandbox.root,
    sandbox,
    config: ConfigSchema.parse({}),
    session: { filesRead: new Set() },
    signal: new AbortController().signal,
    resultBudgetChars: 12_000,
  };
  return { root: sandbox.root, ctx, index: new RepoIndex(sandbox.root) };
}

async function call(
  tool: AnyTool,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  const prepared = await tool.prepare(tool.input.parse(input), ctx);
  return isToolAction(prepared) ? prepared.run() : prepared;
}

const FILES = {
  'src/cart.ts':
    'export class Cart {\n  items: number[] = [];\n  add(price: number): void {\n    this.items.push(price);\n  }\n  total(): number {\n    return sum(this.items);\n  }\n}\n\nexport function sum(values: number[]): number {\n  return values.reduce((a, b) => a + b, 0);\n}\n',
  'src/checkout.ts':
    "import { Cart, sum } from './cart';\nexport function checkout(cart: Cart) {\n  return sum(cart.items) * 1.2;\n}\n",
  'ignored/generated.js': 'function hidden() {}\n',
  '.gitignore': 'ignored/\n',
};

describe('find_symbol', () => {
  it('finds a definition with its signature and users', async () => {
    const { ctx, index } = await setup(FILES);
    const result = await call(findSymbolTool(index), { name: 'sum' }, ctx);
    expect(result.isError).toBeFalsy();
    expect(result.content).toContain('src/cart.ts:11  function sum');
    expect(result.content).toContain('export function sum(values: number[]): number');
    expect(result.content).toMatch(/sum is used in: .*src\/checkout\.ts/);
  });

  it('finds methods by Class.method and says when nothing matches', async () => {
    const { ctx, index } = await setup(FILES);
    const tool = findSymbolTool(index);
    expect((await call(tool, { name: 'Cart.total' }, ctx)).content).toContain('method Cart.total');
    const missing = await call(tool, { name: 'nothingLikeThis' }, ctx);
    expect(missing.content).toContain('No definition named nothingLikeThis');
  });

  it('sees files the agent changed since the last call', async () => {
    const { root, ctx, index } = await setup(FILES);
    const tool = findSymbolTool(index);
    await call(tool, { name: 'sum' }, ctx);
    await writeFile(
      join(root, 'src/tax.ts'),
      'export function vat(n: number) { return n * 0.2; }\n',
    );
    expect((await call(tool, { name: 'vat' }, ctx)).content).toContain('src/tax.ts:1');
  });
});

describe('file_outline', () => {
  it('lists symbols with line numbers', async () => {
    const { ctx, index } = await setup(FILES);
    const result = await call(fileOutlineTool(index), { path: 'src/cart.ts' }, ctx);
    expect(result.content).toBe(
      'src/cart.ts:\n    1  class     Cart\n    3  method    Cart.add\n    6  method    Cart.total\n   11  function  sum',
    );
  });

  it('outlines files the index skips, and rejects non-source and outside paths', async () => {
    const { ctx, index } = await setup(FILES);
    const tool = fileOutlineTool(index);
    expect((await call(tool, { path: 'ignored/generated.js' }, ctx)).content).toContain(
      'function  hidden',
    );
    expect((await call(tool, { path: '.gitignore' }, ctx)).isError).toBe(true);
    expect((await call(tool, { path: '../outside.ts' }, ctx)).isError).toBe(true);
    expect((await call(tool, { path: 'src/missing.ts' }, ctx)).content).toContain('does not exist');
  });
});
