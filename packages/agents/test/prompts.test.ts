import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  coderSystemPrompt,
  initPrompt,
  loadInstructions,
  promptVersion,
  renderPrompt,
  repoMapBudget,
  selectTools,
} from '../src/index.js';

describe('prompts', () => {
  it('generated module matches the Markdown sources', () => {
    const script = fileURLToPath(new URL('../scripts/gen-prompts.mjs', import.meta.url));
    expect(() =>
      execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' }),
    ).not.toThrow();
  });

  it('renders placeholders and refuses missing ones', () => {
    const text = renderPrompt('chat', { os: 'linux', cwd: '/work' });
    expect(text).toContain('Working directory: /work');
    expect(() => renderPrompt('chat', { os: 'linux' })).toThrow(/\{\{cwd\}\}/);
    expect(promptVersion('chat')).toBe(1);
  });
});

describe('coder agent', () => {
  it('builds the system prompt with environment and project instructions', () => {
    const text = coderSystemPrompt(
      { cwd: '/work/app', os: 'Linux 6', shell: 'bash', date: '2026-01-02' },
      { instructions: 'Use pnpm, never npm.' },
    );
    expect(text).toContain('Project root: /work/app');
    expect(text).toContain("Today's date: 2026-01-02");
    expect(text).toMatch(/# Project instructions\n[^\n]+\n\nUse pnpm, never npm\.\n$/);
    expect(coderSystemPrompt({ cwd: '/w' }, { instructions: '  ' })).not.toContain(
      'Project instructions',
    );
  });

  it('appends the repo map after the project instructions', () => {
    const text = coderSystemPrompt(
      { cwd: '/w' },
      { instructions: 'Use pnpm.', repoMap: 'src/a.ts:\n     1│ export function a()' },
    );
    expect(text.indexOf('# Project instructions')).toBeLessThan(text.indexOf('# Repository map'));
    expect(text).toMatch(
      /# Repository map\n[^\n]+\n\nsrc\/a\.ts:\n {5}1│ export function a\(\)\n$/,
    );
  });

  it('sizes the repo map by tier, capped at 10% of the context', () => {
    expect(repoMapBudget('small', 32_768)).toBe(1024);
    expect(repoMapBudget('large', 32_768)).toBe(3276);
    expect(repoMapBudget('medium', 131_072, 500)).toBe(500);
  });

  it('offers small models only the core tools', () => {
    const small = selectTools('small').map((t) => t.name);
    const large = selectTools('large').map((t) => t.name);
    expect(small).not.toContain('git');
    expect(small).toEqual(expect.arrayContaining(['read_file', 'edit_file', 'run_command']));
    expect(large).toContain('git');
  });
});

describe('project instructions', () => {
  it('prefers ANVIL.md, falls back to AGENTS.md, and adds personal instructions', async () => {
    const root = await mkdtemp(join(tmpdir(), 'anvil-instr-'));
    const home = await mkdtemp(join(tmpdir(), 'anvil-home-'));
    expect(await loadInstructions(root, home)).toEqual({ text: '', sources: [] });

    await writeFile(join(root, 'AGENTS.md'), 'Use pnpm.\n');
    expect((await loadInstructions(root)).text).toBe('Use pnpm.');

    await writeFile(join(root, 'ANVIL.md'), 'Run `make test`.\n');
    await writeFile(join(home, 'ANVIL.md'), 'Answer in British English.');
    const loaded = await loadInstructions(root, home);
    expect(loaded.text).toBe(
      'Run `make test`.\n\nPersonal preferences of this user:\nAnswer in British English.',
    );
    expect(loaded.sources).toEqual([join(root, 'ANVIL.md'), join(home, 'ANVIL.md')]);
  });

  it('renders the /init prompt for new and existing files', () => {
    expect(initPrompt()).toContain('Create a file named ANVIL.md');
    expect(initPrompt()).not.toContain('already exists');
    expect(initPrompt('# old')).toMatch(/ANVIL\.md already exists\. Read it first/);
  });
});
