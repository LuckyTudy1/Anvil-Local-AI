import { describe, expect, it } from 'vitest';
import { stableStringify, truncateMiddle } from '../src/index.js';

describe('truncateMiddle', () => {
  it('returns short text unchanged', () => {
    expect(truncateMiddle('abc', 10)).toBe('abc');
  });

  it('drops whole lines from the middle', () => {
    const text = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
    const out = truncateMiddle(text, 200, 'use offset');
    expect(out.startsWith('line 0\nline 1\n')).toBe(true);
    expect(out.endsWith('line 98\nline 99')).toBe(true);
    expect(out).toMatch(/\[\.\.\. \d+ lines omitted; use offset \.\.\.\]/);
    expect(out.length).toBeLessThan(260);
  });

  it('cuts characters when the text is one huge line', () => {
    const text = `START${'x'.repeat(10_000)}END`;
    const out = truncateMiddle(text, 1000);
    expect(out.startsWith('STARTxxx')).toBe(true);
    expect(out.endsWith('xxxEND')).toBe(true);
    expect(out).toContain('characters omitted');
    expect(out.length).toBeLessThan(1100);
  });
});

describe('stableStringify', () => {
  it('sorts object keys at every level', () => {
    expect(stableStringify({ b: 1, a: { d: [2, { z: 1, y: 0 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"y":0,"z":1}]},"b":1}',
    );
  });
});
