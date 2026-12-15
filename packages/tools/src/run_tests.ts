import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { containerFor } from './container.js';
import { runShell } from './run_command.js';
import { truncateMiddle } from './util/text.js';

/**
 * run_tests: run the project's test suite with a detected command and return
 * a result shaped for a small model: pass or fail first, then the failures,
 * not 400 lines of passing test names. The agent loop also calls it on its
 * own after a turn that changed files (DESIGN.md §8, D-021).
 */

export interface TestCommand {
  command: string;
  /** Where the command came from, e.g. "package.json" or "config". */
  source: string;
}

const NPM_DEFAULT_TEST = /no test specified/;

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** Work out how this project runs its tests, or undefined if it is not clear. */
export async function detectTestCommand(
  root: string,
  configured?: string,
): Promise<TestCommand | undefined> {
  if (configured?.trim()) return { command: configured.trim(), source: 'config' };
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return undefined;
  }
  const has = (name: string) => entries.includes(name);

  const pkgText = has('package.json') ? await readText(join(root, 'package.json')) : undefined;
  if (pkgText) {
    try {
      const pkg = JSON.parse(pkgText) as { scripts?: Record<string, unknown> };
      const script = pkg.scripts?.['test'];
      if (typeof script === 'string' && !NPM_DEFAULT_TEST.test(script)) {
        const manager = has('pnpm-lock.yaml')
          ? 'pnpm'
          : has('yarn.lock')
            ? 'yarn'
            : has('bun.lockb') || has('bun.lock')
              ? 'bun run'
              : 'npm';
        return { command: `${manager} test`, source: 'package.json' };
      }
    } catch {
      // Malformed package.json: fall through to other markers.
    }
  }
  if (has('Cargo.toml')) return { command: 'cargo test', source: 'Cargo.toml' };
  if (has('go.mod')) return { command: 'go test ./...', source: 'go.mod' };
  if (has('deno.json') || has('deno.jsonc')) return { command: 'deno test', source: 'deno.json' };

  const pyproject = has('pyproject.toml') ? await readText(join(root, 'pyproject.toml')) : '';
  const pythonMarkers =
    has('pytest.ini') ||
    has('conftest.py') ||
    /\[tool\.pytest/.test(pyproject ?? '') ||
    (has('setup.cfg') && /\[tool:pytest\]/.test((await readText(join(root, 'setup.cfg'))) ?? ''));
  if (pythonMarkers) return { command: 'python -m pytest -q', source: 'pytest config' };
  if (has('tests') || has('test')) {
    for (const dir of ['tests', 'test']) {
      if (!has(dir)) continue;
      const files = await readdir(join(root, dir)).catch(() => [] as string[]);
      if (files.some((f) => /^test_.*\.py$|_test\.py$/.test(f))) {
        return { command: 'python -m pytest -q', source: `${dir}/` };
      }
    }
  }
  const makefile = has('Makefile') ? await readText(join(root, 'Makefile')) : undefined;
  if (makefile && /^test:/m.test(makefile)) return { command: 'make test', source: 'Makefile' };
  return undefined;
}

// Built from a string: a regex literal with the escape character trips no-control-regex.
const ANSI_COLOR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

const FAILURE_LINE =
  /\b(fail(ed|ure|ing)?|error|assert(ion)?|expected|received|traceback|panic(ked)?|exception|not ok)\b|✗|✖|×|●/i;

/**
 * Keep what explains a failure: lines that look like failures or assertion
 * output, with a little context, plus the end of the output (where most
 * runners print their summary).
 */
export function summarizeTestOutput(output: string, budgetChars: number): string {
  const lines = output.replace(/\r\n/g, '\n').replace(ANSI_COLOR, '').split('\n');
  if (output.length <= budgetChars) return lines.join('\n').trimEnd();
  const keep = new Set<number>();
  const tailStart = Math.max(0, lines.length - 25);
  for (let i = tailStart; i < lines.length; i++) keep.add(i);
  for (let i = 0; i < tailStart; i++) {
    if (!FAILURE_LINE.test(lines[i]!)) continue;
    for (let j = Math.max(0, i - 2); j <= Math.min(lines.length - 1, i + 6); j++) keep.add(j);
  }
  const parts: string[] = [];
  let last = -1;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i > last + 1) parts.push(`[... ${i - last - 1} lines omitted ...]`);
    parts.push(lines[i]!);
    last = i;
  }
  return truncateMiddle(parts.join('\n').trimEnd(), budgetChars);
}

export const runTestsTool = defineTool({
  name: 'run_tests',
  description:
    "Run the project's test suite and get pass or fail with the failing tests and their errors. Use it after you change code, and fix any failures before you finish.",
  input: z.object({}),
  kind: 'exec',
  tier: 'core',
  example: {},
  nameAliases: ['test', 'run_test', 'tests', 'npm_test', 'pytest'],
  async prepare(_input, ctx) {
    const detected = await detectTestCommand(ctx.root, ctx.config.verify.test_command);
    if (!detected) {
      return toolError(
        'No test command was found for this project. Use run_command to run the tests if you know how, or tell the user that verify.test_command can be set in .anvil/config.toml.',
      );
    }
    const timeoutMs = ctx.config.verify.timeout * 1000;
    return {
      preview: { title: `Run tests: ${detected.command}`, command: detected.command },
      permissionKey: `run_command:${detected.command}`,
      // Test runs can write snapshots and caches; checkpoint so /undo covers them.
      writes: true,
      async run() {
        const result = await runShell(detected.command, {
          cwd: ctx.root,
          timeoutMs,
          signal: ctx.signal,
          container: containerFor(ctx),
          ...(ctx.onOutput ? { onOutput: ctx.onOutput } : {}),
        });
        const seconds = (result.durationMs / 1000).toFixed(1);
        const output = summarizeTestOutput(result.output, ctx.resultBudgetChars);
        if (result.aborted) {
          return {
            content: 'The test run was stopped by the user.',
            isError: true,
            summary: 'stopped',
          };
        }
        if (result.timedOut) {
          return {
            content: `The tests did not finish within ${timeoutMs / 1000} seconds (${detected.command}).\n${output}`,
            isError: true,
            summary: 'timeout',
          };
        }
        if (result.exitCode === 0 && ranNoTests(result.output)) {
          return {
            content: `No tests ran (${detected.command}, exit code 0): no test files were found, so nothing was checked. If the task asks for tests, add them; otherwise do not say that the tests passed.\n${output}`,
            summary: `no tests, ${seconds}s`,
          };
        }
        const passed = result.exitCode === 0;
        return {
          content: `${passed ? 'Tests passed' : 'Tests FAILED'} (${detected.command}, exit code ${result.exitCode}).\n${output || '(no output)'}`,
          ...(passed ? {} : { isError: true }),
          summary: `${passed ? 'passed' : 'failed'}, ${seconds}s`,
        };
      },
    };
  },
});

/**
 * Whether a test runner's output says it found no tests. `node --test` and
 * `go test` exit 0 then, and a model told "Tests passed" repeats it.
 */
export function ranNoTests(output: string): boolean {
  return (
    /^# tests 0\s*$/m.test(output) || // node --test, TAP reporter
    /^\u2139 tests 0\s*$/m.test(output) || // node --test, spec reporter
    /^Ran 0 tests\b/m.test(output) || // unittest
    /\bno tests ran\b/i.test(output) || // pytest
    (/\[no test files\]/.test(output) && !/^(ok|FAIL|---)\s/m.test(output)) // go test
  );
}
