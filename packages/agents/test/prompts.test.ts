import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { promptVersion, renderPrompt } from '../src/index.js';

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
