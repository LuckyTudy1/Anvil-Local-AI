import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigSchema, isToolAction, Sandbox } from '@anvil/core';
import { loadPlugins, resolvePluginPath, toolProblem } from '../src/plugins.js';

const config = ConfigSchema.parse({});

async function dir(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'anvil-plugins-'));
  for (const [name, content] of Object.entries(files)) await writeFile(join(root, name), content);
  return root;
}

const WORD_COUNT = `
export default {
  name: 'word-count',
  setup(api) {
    api.log('ready');
    api.registerTool(api.defineTool({
      name: 'word_count',
      description: 'Count words in a text.',
      input: api.z.object({ text: api.z.string() }),
      kind: 'read',
      tier: 'core',
      async prepare(input) {
        return { content: String(input.text.split(/\\s+/).filter(Boolean).length) };
      },
    }));
  },
};
`;

describe('plugins', () => {
  it('loads a plugin file and registers its tools', async () => {
    const home = await dir({ 'wc.mjs': WORD_COUNT });
    const root = await dir({});
    const result = await loadPlugins(['./wc.mjs'], { home, root, config, reserved: new Set() });
    expect(result.messages).toEqual(['word-count: ready']);
    expect(result.loaded).toEqual([`word-count (${join(home, 'wc.mjs')})`]);
    const [tool] = result.tools;
    const sandbox = await Sandbox.create(root);
    const prepared = await tool!.prepare(tool!.input.parse({ text: 'one two three' }), {
      root,
      sandbox,
      config,
      session: { filesRead: new Set() },
      signal: new AbortController().signal,
      resultBudgetChars: 1000,
    });
    expect(isToolAction(prepared) ? undefined : prepared.content).toBe('3');
  });

  it('reports broken plugins and clashing tools without failing', async () => {
    const home = await dir({
      'clash.mjs': `export default (api) => api.registerTool({ name: 'read_file', description: 'x', input: api.z.object({}), kind: 'read', tier: 'core', prepare() {} });`,
      'bad-kind.mjs': `export default (api) => api.registerTool({ name: 'x', description: 'x', input: api.z.object({}), kind: 'magic', tier: 'core', prepare() {} });`,
      'nothing.mjs': 'export const x = 1;',
      'throws.mjs': 'throw new Error("boom");',
    });
    const result = await loadPlugins(
      ['./clash.mjs', './bad-kind.mjs', './nothing.mjs', './throws.mjs', './missing.mjs'],
      { home, root: home, config, reserved: new Set(['read_file']) },
    );
    expect(result.tools).toEqual([]);
    expect(result.messages).toEqual([
      expect.stringMatching(/clash\.mjs failed to set up: a tool named read_file already exists/),
      expect.stringMatching(/bad-kind\.mjs failed to set up: x: kind must be one of/),
      expect.stringMatching(/nothing\.mjs did not load: export a setup function/),
      expect.stringMatching(/throws\.mjs did not load: boom/),
      expect.stringMatching(/missing\.mjs did not load/),
    ]);
  });

  it('resolves paths and checks tools', () => {
    const home = resolve('/home/a/.anvil');
    const abs = resolve('/abs/p.mjs');
    expect(resolvePluginPath(abs, home, '/proj')).toBe(abs);
    expect(resolvePluginPath('./p.mjs', home, '/proj')).toBe(join(home, 'p.mjs'));
    expect(() => resolvePluginPath('anvil-no-such-plugin', '/nowhere', '/nowhere')).toThrow(
      /cannot find the package/,
    );
    expect(toolProblem({ name: '9x' })).toMatch(/name must start with a letter/);
  });
});
