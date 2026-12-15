import { describe, expect, it } from 'vitest';
import { checkSyntax } from '../src/index.js';

describe('checkSyntax', () => {
  it('passes valid code', async () => {
    expect(
      await checkSyntax('a.js', 'export function f(a) {\n  return a + 1;\n}\n'),
    ).toBeUndefined();
    expect(await checkSyntax('a.py', 'def f(a):\n    return a\n')).toBeUndefined();
  });

  it('finds the line of a stray closing brace (seen with qwen2.5-coder-7b)', async () => {
    const broken = [
      "test('mode', () => {",
      '  assert.equal(mode([1, 2, 2, 3]), 2);',
      '});',
      '  assert.equal(median([3, 1, 2]), 2);',
      '});',
      '',
    ].join('\n');
    const problem = await checkSyntax('test/stats.test.js', broken);
    expect(problem).toBeDefined();
    expect(problem!.line).toBeGreaterThanOrEqual(4);
  });

  it('finds unclosed blocks in other languages', async () => {
    expect(await checkSyntax('main.go', 'package main\n\nfunc main() {\n')).toMatchObject({
      line: 3,
    });
    expect((await checkSyntax('app.ts', 'const x: number = (1 + ;\n'))?.line).toBe(1);
  });

  it('skips files it has no grammar for', async () => {
    expect(await checkSyntax('notes.md', '}}}')).toBeUndefined();
    expect(await checkSyntax('player.gd', 'func broken(:\n')).toBeUndefined();
  });
});
