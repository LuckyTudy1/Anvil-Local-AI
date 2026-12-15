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

/** A temp project with the given files, and a ToolContext pointing at it. */
export async function project(
  files: Record<string, string> = {},
  overrides: Partial<ToolContext> = {},
) {
  const root = await mkdtemp(join(tmpdir(), 'anvil-tools-'));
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
    ...overrides,
  };
  return { root: sandbox.root, ctx };
}

/** Validate input with the tool's schema, prepare, and run (no permission step). */
export async function call(
  tool: AnyTool,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  const parsed = tool.input.parse(input);
  const prepared = await tool.prepare(parsed, ctx);
  return isToolAction(prepared) ? prepared.run() : prepared;
}
