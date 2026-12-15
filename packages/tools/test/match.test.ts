import { describe, expect, it } from 'vitest';
import { findMatch, reindent, similarity } from '../src/edit/match.js';
import {
  definedNames,
  duplicatedDefinitions,
  removedDefinitions,
} from '../src/edit/definitions.js';

function apply(content: string, search: string, replace: string): string {
  const outcome = findMatch(content, search, replace);
  if (!outcome.ok) throw new Error(outcome.message);
  const { start, end, replacement } = outcome.match;
  return content.slice(0, start) + replacement + content.slice(end);
}

const strategy = (content: string, search: string) => {
  const outcome = findMatch(content, search, 'x');
  return outcome.ok ? outcome.match.strategy : outcome.kind;
};

const file = [
  'function a() {',
  '  if (ready) {',
  '    start();',
  '  }',
  '}',
  '',
  'function b() {',
  '  return 2;',
  '}',
].join('\n');

describe('findMatch', () => {
  it('replaces an exact unique match', () => {
    expect(apply(file, '  return 2;', '  return 3;')).toContain('  return 3;');
    expect(strategy(file, 'return 2;')).toBe('exact');
  });

  it('reports ambiguous matches with line numbers', () => {
    const outcome = findMatch('x = 1;\ny = 2;\nx = 1;\n', 'x = 1;', 'x = 3;');
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.kind).toBe('ambiguous');
      expect(outcome.message).toMatch(/2 places \(line 1, line 3\)/);
    }
  });

  it('names the nearest lines that tell two copies apart', () => {
    const block = 'if (a) {\n  run();\n}\n\n';
    const outcome = findMatch(
      `function one() {\n${block}}\nfunction two() {\n${block}}\n`,
      'run();',
      'go();',
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.message).toContain(
        'The nearest lines that differ are above them: line 1 is "function one() {"; line 7 is "function two() {". Extend <search> up to the line of the place you mean.',
      );
    }
  });

  it('ignores trailing whitespace', () => {
    expect(strategy(file, 'function b() {   \n  return 2;')).toBe('trailing-whitespace');
  });

  it('ignores indentation and re-indents the replacement', () => {
    const search = 'if (ready) {\n  start();\n}';
    const replace = 'if (ready) {\n  start();\n  log("started");\n}';
    expect(strategy(file, search)).toBe('indentation');
    expect(apply(file, search, replace)).toContain(
      '  if (ready) {\n    start();\n    log("started");\n  }',
    );
  });

  it('removes indentation when the search was indented too much', () => {
    const search = '      return 2;';
    expect(apply(file, `${search}\n    }`, '      return 4;\n    }')).toContain(
      'function b() {\n  return 4;\n}',
    );
  });

  it('ignores blank-line differences', () => {
    const search = '}\nfunction b() {';
    expect(strategy(file, search)).toBe('blank-lines');
    expect(apply(file, search, '}\n\nfunction c() {')).toContain('function c() {');
  });

  it('ignores blank lines around the search block', () => {
    expect(apply(file, '\n\n  return 2;\n\n', '  return 5;')).toContain('  return 5;');
  });

  it('strips line-number prefixes copied from read_file output', () => {
    const search = '7\tfunction b() {\n8\t  return 2;';
    const replace = '7\tfunction b() {\n8\t  return 9;';
    expect(strategy(file, search)).toBe('line-number-prefixes');
    expect(apply(file, search, replace)).toContain('function b() {\n  return 9;');
  });

  it('strips the gutter when only the first line lacks one (seen with qwen2.5-coder-7b)', () => {
    const stats =
      'export function mean(v) {\n  return 0;\n}\n\n/** Median. */\nexport function median(v) {\n  return 1;\n}\n';
    const search = '/** Median. */\n6\texport function median(v) {\n7\t  return 1;\n8\t}';
    const replace = '/** Median. */\n6\texport function median(v) {\n7\t  return 2;\n8\t}';
    expect(strategy(stats, search)).toBe('line-number-prefixes');
    expect(apply(stats, search, replace)).toContain('export function median(v) {\n  return 2;\n}');
  });

  it('strips a renumbered gutter from the replacement (seen with qwen2.5-coder-7b)', () => {
    const stats = 'export function median(v) {\n  return 1;\n}\n';
    const search = 'export function median(v) {\n2\t  return 1;\n3\t}';
    // New lines numbered 2..5, then the kept function restarts at 1.
    const replace =
      'export function mode(v) {\n2\t  return 0;\n3\t}\n4\t\n1\texport function median(v) {\n2\t  return 1;\n3\t}';
    expect(apply(stats, search, replace)).toBe(
      'export function mode(v) {\n  return 0;\n}\n\nexport function median(v) {\n  return 1;\n}\n',
    );
  });

  it('strips a gutter that appears only in the replacement', () => {
    expect(
      apply(file, 'function b() {\n  return 2;', '7\tfunction b() {\n8\t  return 9;'),
    ).toContain('function b() {\n  return 9;');
    // Real numbered data in both blocks is left alone.
    const tsv = 'id\tname\n1\tapple\n2\tpear\n';
    expect(apply(tsv, '1\tapple\n2\tpear', '1\tapple\n2\tplum')).toBe(
      'id\tname\n1\tapple\n2\tplum\n',
    );
  });

  it('reads escaped line breaks and a one-line gutter (seen with qwen2.5-coder-7b)', () => {
    const stats = '/** Median. */\nexport function median(v) {\n  return 1;\n}\n';
    const search = '/** Median. */\\n2\texport function median(v) {';
    const replace =
      '/** Median. */\n2\texport function median(v) {\n\n/** Mode. */\nexport function mode(v) {}';
    expect(apply(stats, search, replace)).toBe(
      '/** Median. */\nexport function median(v) {\n\n/** Mode. */\nexport function mode(v) {}\n  return 1;\n}\n',
    );
    // A file that really contains backslash-n is matched literally.
    const escaped = "const s = 'a\\nb';\n";
    expect(apply(escaped, "'a\\nb'", "'c'")).toBe("const s = 'c';\n");
  });

  it('does not mistake numbered code for a gutter', () => {
    const data = 'rows:\n1  apple\n5  pear\n9  plum\n';
    // Not consecutive, so not a gutter: matched literally.
    expect(strategy(data, 'rows:\n1  apple\n5  pear')).toBe('exact');
  });

  it('handles tabs in the file and spaces in the search', () => {
    const tabbed = 'func main() {\n\tfmt.Println("hi")\n}\n';
    expect(apply(tabbed, '    fmt.Println("hi")', '    fmt.Println("bye")')).toBe(
      'func main() {\n\tfmt.Println("bye")\n}\n',
    );
  });

  it('shows the closest region when nothing matches', () => {
    const outcome = findMatch(file, 'function b() {\n  return 3;\n}', 'x');
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.kind).toBe('not_found');
      expect(outcome.message).toMatch(/closest match is lines 7-9/);
      expect(outcome.message).toContain('  return 2;');
    }
  });

  it('does not tolerate token differences', () => {
    expect(findMatch(file, 'return 3;', 'x').ok).toBe(false);
  });

  it('rejects an empty search', () => {
    const outcome = findMatch(file, '  \n', 'x');
    expect(outcome.ok).toBe(false);
  });
});

describe('helpers', () => {
  it('reindent adds the file indentation', () => {
    expect(reindent('a\n  b', ['a'], ['    a'])).toBe('    a\n      b');
  });

  it('similarity is 1 for equal text and low for unrelated text', () => {
    expect(similarity('return 2;', 'return 2;')).toBe(1);
    expect(similarity('return 2;', 'import os')).toBeLessThan(0.3);
  });
});

describe('removedDefinitions', () => {
  it('finds definitions the replacement dropped', () => {
    const search = 'export function median(values) {\n  return 1;\n}\n';
    expect(removedDefinitions(search, 'export function mode(values) {\n  return 2;\n}\n')).toEqual([
      'median',
    ]);
    expect(removedDefinitions(search, `${search}\nexport function mode() {}\n`)).toEqual([]);
  });

  it('covers common languages and ignores names still referenced', () => {
    expect(definedNames('def load(path):\nclass Store:\nasync def run():')).toEqual([
      'load',
      'Store',
      'run',
    ]);
    expect(definedNames('pub fn parse() {}\nfunc (s *S) Serve() {}\nstruct Point {')).toEqual([
      'parse',
      'Serve',
      'Point',
    ]);
    expect(
      definedNames('export const $state = 1;\ninterface Props {}\n  const local = 2;'),
    ).toEqual(['$state', 'Props']);
    expect(removedDefinitions('def old():\n  pass', 'def new():\n  return old_value')).toEqual([
      'old',
    ]);
    expect(removedDefinitions('def old():\n  pass', 'def new():\n  return old()')).toEqual([]);
  });
});

describe('duplicatedDefinitions', () => {
  it('names definitions an edit repeated (seen with qwen2.5-coder-7b)', () => {
    const before = 'export function median(v) {\n  return 1;\n}\n';
    const after = `${before}\nexport function mode(v) {}\n${before}`;
    expect(duplicatedDefinitions(before, after)).toEqual(['median']);
    expect(duplicatedDefinitions(before, `${before}\nexport function mode(v) {}\n`)).toEqual([]);
  });

  it('ignores overload signatures and names that were already duplicated', () => {
    const overloads =
      'function f(a: string): void;\nfunction f(a: number): void;\nfunction f(a) {}\n';
    expect(duplicatedDefinitions('', overloads)).toEqual([]);
    const twice = 'def f():\n    pass\ndef f():\n    pass\n';
    expect(duplicatedDefinitions(twice, `${twice}x = 1\n`)).toEqual([]);
  });
});
