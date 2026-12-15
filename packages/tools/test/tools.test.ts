import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigSchema, isToolAction } from '@anvil/core';
import { describe, expect, it } from 'vitest';
import {
  askUserTool,
  detectTestCommand,
  editFileTool,
  gitTool,
  globTool,
  grepTool,
  listDirTool,
  ranNoTests,
  readFileTool,
  runCommandTool,
  runTestsTool,
  summarizeTestOutput,
  writeFileTool,
} from '../src/index.js';
import { call, project } from './helpers.js';

describe('read_file', () => {
  it('numbers lines and records the read', async () => {
    const { ctx } = await project({ 'src/a.ts': 'one\ntwo\nthree\n' });
    const result = await call(readFileTool, { path: 'src/a.ts' }, ctx);
    expect(result.content).toBe('1\tone\n2\ttwo\n3\tthree');
    expect(result.summary).toBe('3 lines');
    expect(ctx.session.filesRead.has('src/a.ts')).toBe(true);
  });

  it('pages long files and says how to read more', async () => {
    const body = Array.from({ length: 1000 }, (_, i) => `line ${i + 1}`).join('\n');
    const { ctx } = await project({ 'big.txt': body }, { resultBudgetChars: 6000 });
    const first = await call(readFileTool, { path: 'big.txt' }, ctx);
    expect(first.content).toMatch(
      /\[Showing lines 1-100 of 1000\. Use start_line=101 to read more\.\]/,
    );
    const later = await call(readFileTool, { path: 'big.txt', start_line: 990 }, ctx);
    expect(later.content.split('\n')[0]).toBe(' 990\tline 990');
    expect(later.content).toMatch(/lines 990-1000 of 1000/);
  });

  it('explains missing files, directories, binaries and paths outside the project', async () => {
    const { ctx, root } = await project({ 'dir/x.txt': 'x' });
    await writeFile(join(root, 'bin.dat'), Buffer.from([0, 1, 2]));
    expect((await call(readFileTool, { path: 'nope.ts' }, ctx)).content).toMatch(/does not exist/);
    expect((await call(readFileTool, { path: 'dir' }, ctx)).content).toMatch(/is a directory/);
    expect((await call(readFileTool, { path: 'bin.dat' }, ctx)).content).toMatch(/binary/);
    const outside = await call(readFileTool, { path: '../../etc/passwd' }, ctx);
    expect(outside.isError).toBe(true);
    expect(outside.content).toMatch(/outside the project/);
  });
});

describe('list_dir and glob', () => {
  const files = {
    '.gitignore': 'dist/\n*.log\n',
    'src/index.ts': '',
    'src/lib/util.ts': '',
    'src/lib/deep/x.ts': '',
    'dist/out.js': '',
    'debug.log': '',
    'node_modules/pkg/index.js': '',
    'README.md': '',
  };

  it('lists a tree, honouring .gitignore and skipping node_modules', async () => {
    const { ctx } = await project(files);
    const result = await call(listDirTool, { path: '.', depth: 2 }, ctx);
    expect(result.content).toBe(
      ['.gitignore', 'README.md', 'src/', '  index.ts', '  lib/'].join('\n'),
    );
  });

  it('honours nested .gitignore files', async () => {
    const { ctx } = await project({ ...files, 'src/.gitignore': 'lib/\n' });
    const result = await call(listDirTool, { path: 'src', depth: 3 }, ctx);
    expect(result.content).not.toContain('lib');
  });

  it('globs anywhere for bare patterns and respects ignores', async () => {
    const { ctx } = await project(files);
    expect((await call(globTool, { pattern: '*.ts' }, ctx)).content.split('\n')).toEqual([
      'src/index.ts',
      'src/lib/deep/x.ts',
      'src/lib/util.ts',
    ]);
    expect((await call(globTool, { pattern: 'src/lib/*.ts' }, ctx)).content).toBe(
      'src/lib/util.ts',
    );
    expect((await call(globTool, { pattern: '*.js' }, ctx)).content).toMatch(/No files/);
  });
});

describe('grep', () => {
  const files = {
    'src/a.ts': 'export function login() {}\nconst x = login();\n',
    'src/b.py': 'def login():\n    pass\n',
    'ignored/c.ts': 'login',
    '.gitignore': 'ignored/\n',
  };

  it('finds matches as path:line: text, honouring ignores', async () => {
    const { ctx } = await project(files);
    const result = await call(grepTool, { pattern: 'login\\(' }, ctx);
    expect(result.content.split('\n')).toEqual([
      'src/a.ts:1: export function login() {}',
      'src/a.ts:2: const x = login();',
      'src/b.py:1: def login():',
    ]);
    expect(result.summary).toBe('3 matches in 2 files');
  });

  it('filters by glob and is case-insensitive by default', async () => {
    const { ctx } = await project(files);
    expect((await call(grepTool, { pattern: 'DEF LOGIN', glob: '*.py' }, ctx)).content).toBe(
      'src/b.py:1: def login():',
    );
  });

  it('searches literally when the pattern is not a valid regex', async () => {
    const { ctx } = await project(files);
    const result = await call(grepTool, { pattern: 'login(' }, ctx);
    expect(result.content).toContain('src/a.ts:1:');
  });

  it('retries code-like patterns as plain text when the regex finds nothing (seen with qwen2.5-coder-7b)', async () => {
    const { ctx } = await project(files);
    const result = await call(grepTool, { pattern: 'function login() {' }, ctx);
    expect(result.content).toBe(
      'src/a.ts:1: export function login() {}\n[No regex matches, so these are plain-text matches.]',
    );
    const multi = await call(grepTool, { pattern: 'login() {}\\nconst' }, ctx);
    expect(multi.content).toMatch(/No matches .*one line at a time/);
  });
});

describe('edit_file', () => {
  it('shows a diff in the preview and applies it on run', async () => {
    const { ctx, root } = await project({ 'a.ts': 'const a = 1;\nconst b = 2;\n' });
    const prepared = await editFileTool.prepare(
      { path: 'a.ts', search: 'const b = 2;', replace: 'const b = 3;' },
      ctx,
    );
    expect(isToolAction(prepared)).toBe(true);
    if (!isToolAction(prepared)) return;
    expect(prepared.writes).toBe(true);
    expect(prepared.preview.diffs![0]!.diff).toContain('-const b = 2;\n+const b = 3;');
    expect(await readFile(join(root, 'a.ts'), 'utf8')).toContain('const b = 2;'); // not yet applied
    const result = await prepared.run();
    expect(result.content).toBe('Edited a.ts: +1 -1.');
    expect(await readFile(join(root, 'a.ts'), 'utf8')).toBe('const a = 1;\nconst b = 3;\n');
  });

  it('preserves CRLF line endings', async () => {
    const { ctx, root } = await project({ 'win.txt': 'a\r\nb\r\n' });
    await call(editFileTool, { path: 'win.txt', search: 'b', replace: 'c\nd' }, ctx);
    expect(await readFile(join(root, 'win.txt'), 'utf8')).toBe('a\r\nc\r\nd\r\n');
  });

  it('rejects placeholder comments in the replacement', async () => {
    const { ctx } = await project({ 'a.ts': 'function f() {\n  return 1;\n}\n' });
    const result = await call(
      editFileTool,
      {
        path: 'a.ts',
        search: 'function f() {\n  return 1;\n}',
        replace: 'function f() {\n  // ... existing code ...\n  return 2;\n}',
      },
      ctx,
    );
    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/placeholder/);
  });

  it('explains a failed match with the closest text', async () => {
    const { ctx } = await project({ 'a.ts': 'const value = compute(1);\n' });
    const result = await call(
      editFileTool,
      { path: 'a.ts', search: 'const value = compute(2);', replace: 'x' },
      ctx,
    );
    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/closest match is line 1/);
  });

  it('refuses to edit missing files and protected folders', async () => {
    const { ctx } = await project({});
    expect(
      (await call(editFileTool, { path: 'new.ts', search: 'a', replace: 'b' }, ctx)).content,
    ).toMatch(/write_file/);
    expect(
      (await call(editFileTool, { path: '.git/config', search: 'a', replace: 'b' }, ctx)).content,
    ).toMatch(/not allowed/);
  });
});

describe('write_file', () => {
  it('creates new files and folders, adding a final newline', async () => {
    const { ctx, root } = await project({});
    const result = await call(writeFileTool, { path: 'src/new/x.ts', content: 'export {}' }, ctx);
    expect(result.content).toBe('Created src/new/x.ts (new file, 1 line).');
    expect(await readFile(join(root, 'src/new/x.ts'), 'utf8')).toBe('export {}\n');
  });

  it('refuses to overwrite a file the model has not read', async () => {
    const { ctx } = await project({ 'a.ts': 'old\n' });
    expect((await call(writeFileTool, { path: 'a.ts', content: 'new' }, ctx)).content).toMatch(
      /have not read it/,
    );
    await call(readFileTool, { path: 'a.ts' }, ctx);
    expect((await call(writeFileTool, { path: 'a.ts', content: 'new' }, ctx)).content).toMatch(
      /Rewrote a.ts/,
    );
  });

  it('refuses to overwrite with elided content', async () => {
    const { ctx } = await project({ 'a.py': 'import os\n\ndef f():\n    return 1\n' });
    await call(readFileTool, { path: 'a.py' }, ctx);
    const result = await call(
      writeFileTool,
      { path: 'a.py', content: 'import os\n# ... rest of the code unchanged\n' },
      ctx,
    );
    expect(result.content).toMatch(/placeholder/);
  });
});

describe('run_command', () => {
  it('returns exit code and output', async () => {
    const { ctx } = await project({ 'a.txt': 'hello\n' });
    const ok = await call(runCommandTool, { command: 'cat a.txt && echo err >&2' }, ctx);
    expect(ok.content).toBe('Exit code: 0\nhello\nerr');
    expect(ok.isError).toBe(false);
    const fail = await call(runCommandTool, { command: 'exit 3' }, ctx);
    expect(fail.content).toMatch(/^Exit code: 3/);
    expect(fail.isError).toBe(true);
  });

  it('stops at the timeout', async () => {
    const { ctx } = await project({});
    const result = await call(runCommandTool, { command: 'sleep 5', timeout_seconds: 1 }, ctx);
    expect(result.content).toMatch(/Stopped after 1 seconds/);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    const { ctx } = await project({}, { signal: controller.signal });
    setTimeout(() => controller.abort(), 200);
    const result = await call(runCommandTool, { command: 'sleep 5' }, ctx);
    expect(result.content).toMatch(/Stopped by the user/);
  });

  it('refuses dev servers and watchers', async () => {
    const { ctx } = await project({});
    for (const command of [
      'npm run dev',
      'npx vite',
      'vitest --watch',
      'python -m http.server 8000',
    ]) {
      expect((await call(runCommandTool, { command }, ctx)).content).toMatch(/never exits/);
    }
    expect(isToolAction(await runCommandTool.prepare({ command: 'npx vite build' }, ctx))).toBe(
      true,
    );
  });

  it('streams output and uses a program-level permission key', async () => {
    const chunks: string[] = [];
    const { ctx } = await project({}, { onOutput: (c) => chunks.push(c) });
    const prepared = await runCommandTool.prepare({ command: 'npm run build -- --prod' }, ctx);
    expect(isToolAction(prepared) && prepared.permissionKey).toBe('run_command:npm run build');
    await call(runCommandTool, { command: 'echo streamed' }, ctx);
    expect(chunks.join('')).toContain('streamed');
  });
});

describe('git', () => {
  it('runs status in the project repository', async () => {
    const { ctx, root } = await project({ 'a.txt': 'a' });
    execFileSync('git', ['init', '-q'], { cwd: root });
    const result = await call(gitTool, { action: 'status' }, ctx);
    expect(result.content).toContain('?? a.txt');
  });

  it('builds a quoted commit command for the approval preview', async () => {
    const { ctx } = await project({});
    const prepared = await gitTool.prepare({ action: 'commit', message: "it's done" }, ctx);
    expect(isToolAction(prepared) && prepared.preview.command).toBe(
      process.platform === 'win32'
        ? `git add -A && git commit -m "it's done"`
        : `git add -A && git commit -m 'it'\\''s done'`,
    );
  });
});

describe('ask_user', () => {
  it('asks through the context, or explains when nobody can answer', async () => {
    const { ctx } = await project({}, { askUser: async () => 'JWT' });
    expect((await call(askUserTool, { question: 'JWT or sessions?' }, ctx)).content).toBe(
      'The user answered: JWT',
    );
    const { ctx: headless } = await project({});
    expect((await call(askUserTool, { question: '?' }, headless)).content).toMatch(
      /No user is available/,
    );
  });
});

describe('edit_file deleted-definition warning', () => {
  it('tells the model when an edit deleted a function', async () => {
    const { ctx } = await project({
      'stats.js':
        'export function mean(v) {\n  return 0;\n}\n\nexport function median(v) {\n  return 1;\n}\n',
    });
    ctx.session.filesRead.add('stats.js');
    const result = await call(
      editFileTool,
      {
        path: 'stats.js',
        search: 'export function median(v) {\n  return 1;\n}',
        replace: 'export function mode(v) {\n  return 2;\n}',
      },
      ctx,
    );
    expect(result.content).toMatch(
      /Note: this edit deleted median\. If you meant to keep it, add it back now\./,
    );
    expect(result.summary).toBe('+2 -2, deleted median');
  });

  it('warns about duplicated definitions and new syntax errors', async () => {
    // A stand-in checker: a line with "}}" is a syntax error.
    const checkSyntax = async (_path: string, content: string) => {
      const line = content.split('\n').findIndex((l) => l.includes('}}'));
      return line < 0 ? undefined : { line: line + 1, text: content.split('\n')[line]!.trim() };
    };
    const median = 'export function median(v) {\n  return 1;\n}';
    const { ctx } = await project({ 'stats.js': `${median}\n` }, { checkSyntax });
    const result = await call(
      editFileTool,
      {
        path: 'stats.js',
        search: median,
        replace: `${median}\n\nexport function mode(v) {\n  return 2;\n}}\n${median}`,
      },
      ctx,
    );
    expect(result.isError).toBeFalsy();
    expect(result.content).toContain(
      'Warning: median is now defined or imported twice in stats.js, which is an error. You probably repeated existing code in <replace>; remove the extra copy.',
    );
    expect(result.content).toContain('Warning: stats.js now has a syntax error at line 7: }}');

    // A file that was already broken is not blamed on the edit.
    const broken = await project({ 'b.js': 'a }}\nb\n' }, { checkSyntax });
    const edit = await call(editFileTool, { path: 'b.js', search: 'b', replace: 'c' }, broken.ctx);
    expect(edit.content).not.toContain('syntax error');
  });
});

describe('edit_file repeated tail', () => {
  const mean =
    '/** Mean. */\nexport function mean(values) {\n  return values.reduce((s, v) => s + v, 0) / values.length;\n}\n';
  const median =
    'export function median(values) {\n  const sorted = [...values].sort((a, b) => a - b);\n  return sorted[Math.floor(sorted.length / 2)];\n}';
  const mode = '/** Mode. */\nexport function mode(values) {\n  return values[0];\n}';

  it('keeps one copy when <replace> repeats the code after the search text', async () => {
    // A 7B anchored on the comment and pasted the whole function after it again.
    const { root, ctx } = await project({
      'stats.js': `${mean}\n/** Median. */\n${median}\n`,
    });
    const result = await call(
      editFileTool,
      {
        path: 'stats.js',
        search: '/** Median. */',
        replace: `/** Median. */\n${median}\n\n${mode}`,
      },
      ctx,
    );
    expect(await readFile(join(root, 'stats.js'), 'utf8')).toBe(
      `${mean}\n/** Median. */\n${median}\n\n${mode}\n`,
    );
    expect(result.content).toMatch(/repeated 4 lines .* kept one copy of median instead of two/);
    expect(result.content).not.toContain('defined twice');
  });

  it('keeps one copy of re-pasted lines after an anchor line (run 8)', async () => {
    const tests =
      "test('mean', () => {\n  assert.equal(mean([1, 2]), 1.5);\n});\n\ntest('median', () => {\n  assert.equal(median([3, 1, 2]), 2);\n  assert.equal(median([4, 1, 3, 2]), 2.5);\n});\n";
    const modeTest = "test('mode', () => {\n  assert.equal(mode([1, 1, 2]), 1);\n});";
    const { root, ctx } = await project({ 'stats.test.js': tests });
    const result = await call(
      editFileTool,
      {
        path: 'stats.test.js',
        search: "test('median', () => {",
        replace: `test('median', () => {\n  assert.equal(median([3, 1, 2]), 2);\n  assert.equal(median([4, 1, 3, 2]), 2.5);\n});\n\n${modeTest}`,
      },
      ctx,
    );
    expect(await readFile(join(root, 'stats.test.js'), 'utf8')).toBe(`${tests}\n${modeTest}\n`);
    expect(result.content).toMatch(/kept one copy of those lines instead of two/);

    // New code between the anchor and the re-pasted lines.
    const second = await project({ 'a.js': 'function f() {\n  one();\n  two();\n}\n' });
    await call(
      editFileTool,
      {
        path: 'a.js',
        search: 'function f() {',
        replace: 'function f() {\n  zero();\n  one();\n  two();\n}',
      },
      second.ctx,
    );
    expect(await readFile(join(second.root, 'a.js'), 'utf8')).toBe(
      'function f() {\n  zero();\n  one();\n  two();\n}\n',
    );
  });

  it('leaves edits alone when <replace> does not start with the search text', async () => {
    const { root, ctx } = await project({ 'a.txt': 'x\nline one\nline two\n' });
    await call(editFileTool, { path: 'a.txt', search: 'x', replace: 'y\nline one\nline two' }, ctx);
    expect(await readFile(join(root, 'a.txt'), 'utf8')).toBe(
      'y\nline one\nline two\nline one\nline two\n',
    );
  });
});

describe('run_tests', () => {
  it('detects the test command from project files', async () => {
    const detect = async (files: Record<string, string>, configured?: string) =>
      (await detectTestCommand((await project(files)).root, configured))?.command;
    expect(await detect({ 'package.json': '{"scripts":{"test":"vitest run"}}' })).toBe('npm test');
    expect(
      await detect({ 'package.json': '{"scripts":{"test":"jest"}}', 'pnpm-lock.yaml': '' }),
    ).toBe('pnpm test');
    expect(
      await detect({
        'package.json': '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}',
      }),
    ).toBeUndefined();
    expect(await detect({ 'Cargo.toml': '[package]' })).toBe('cargo test');
    expect(await detect({ 'go.mod': 'module x' })).toBe('go test ./...');
    expect(await detect({ 'pyproject.toml': '[tool.pytest.ini_options]\n' })).toBe(
      'python -m pytest -q',
    );
    expect(await detect({ 'tests/test_app.py': '' })).toBe('python -m pytest -q');
    expect(await detect({ Makefile: 'build:\n\ttrue\ntest:\n\ttrue\n' })).toBe('make test');
    expect(await detect({ 'README.md': '' })).toBeUndefined();
    expect(await detect({ 'go.mod': '' }, 'just test')).toBe('just test');
  });

  it('keeps failures and the summary from long output', () => {
    const noise = Array.from({ length: 300 }, (_, i) => `ok ${i} - passing test ${i}`);
    const output = [
      ...noise.slice(0, 150),
      'not ok 151 - mode picks the smallest on ties',
      '  expected: 1',
      '  actual: 2',
      ...noise.slice(150),
      '# pass 299',
      '# fail 1',
    ].join('\n');
    const summary = summarizeTestOutput(output, 2000);
    expect(summary).toContain('not ok 151 - mode picks the smallest on ties\n  expected: 1');
    expect(summary).toContain('# fail 1');
    expect(summary).toMatch(/\[\.\.\. \d+ lines omitted \.\.\.\]/);
    expect(summary.length).toBeLessThanOrEqual(2000);
  });

  it('reports pass or fail with the output', async () => {
    const node = JSON.stringify(process.execPath);
    const withCommand = (command: string) =>
      project({}, { config: ConfigSchema.parse({ verify: { test_command: command } }) });
    const pass = await withCommand(`${node} -e "console.log('3 passed')"`);
    const ok = await call(runTestsTool, {}, pass.ctx);
    expect(ok.isError).toBeFalsy();
    expect(ok.content).toMatch(/^Tests passed \(.*exit code 0\)\.\n3 passed$/);

    const failing = await withCommand(`${node} -e "console.log('1 failed'); process.exit(1)"`);
    const bad = await call(runTestsTool, {}, failing.ctx);
    expect(bad.isError).toBe(true);
    expect(bad.content).toMatch(/^Tests FAILED \(.*exit code 1\)\.\n1 failed$/);

    const none = await project({});
    expect((await call(runTestsTool, {}, none.ctx)).content).toMatch(/^No test command was found/);
  });

  it('does not report a run that found no tests as passing', async () => {
    // `node --test` exits 0 when it finds no test files.
    const { ctx } = await project(
      { 'package.json': '{"scripts":{"test":"node --test"}}', 'src/a.js': 'export {};\n' },
      { config: ConfigSchema.parse({ verify: { test_command: 'node --test' } }) },
    );
    const result = await call(runTestsTool, {}, ctx);
    expect(result.isError).toBeFalsy();
    expect(result.content).toMatch(/^No tests ran \(node --test, exit code 0\)/);
    expect(result.content).toContain('do not say that the tests passed');

    expect(ranNoTests('ℹ tests 0\n')).toBe(true);
    expect(ranNoTests('?   example.com/x\t[no test files]\n')).toBe(true);
    expect(ranNoTests('?   example.com/x\t[no test files]\nok  example.com/y\t0.1s\n')).toBe(false);
    expect(ranNoTests('# tests 3\n# pass 3\n')).toBe(false);
  });
});

describe('duplicate declarations', () => {
  it('warns when an edit imports a name twice, or imports and defines it', async () => {
    const server = "import express from 'express';\n\nconst app = express();\n";
    const { ctx } = await project({ 'server.js': server, 'render.js': "import x from 'x';\n" });
    const twice = await call(
      editFileTool,
      {
        path: 'server.js',
        search: 'const app = express();',
        replace: "import express from 'express';\nconst app = express();",
      },
      ctx,
    );
    expect(twice.content).toContain('express is now defined or imported twice in server.js');

    const both = await call(
      editFileTool,
      {
        path: 'render.js',
        search: "import x from 'x';",
        replace:
          "import x from 'x';\nimport { escapeHtml as esc, type T } from './e.js';\nfunction esc() {}",
      },
      ctx,
    );
    expect(both.content).toContain('esc is now defined or imported twice in render.js');
  });
});
