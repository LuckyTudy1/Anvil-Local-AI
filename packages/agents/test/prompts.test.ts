import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { coderSystemPrompt, promptVersion, renderPrompt, selectTools } from '../src/index.js';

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
      'Use pnpm, never npm.',
    );
    expect(text).toContain('Project root: /work/app');
    expect(text).toContain("Today's date: 2026-01-02");
    expect(text).toMatch(/# Project instructions\n[^\n]+\n\nUse pnpm, never npm\.\n$/);
    expect(coderSystemPrompt({ cwd: '/w' }, '  ')).not.toContain('Project instructions');
  });

  it('offers small models only the core tools', () => {
    const small = selectTools('small').map((t) => t.name);
    const large = selectTools('large').map((t) => t.name);
    expect(small).not.toContain('git');
    expect(small).toEqual(expect.arrayContaining(['read_file', 'edit_file', 'run_command']));
    expect(large).toContain('git');
  });
});
