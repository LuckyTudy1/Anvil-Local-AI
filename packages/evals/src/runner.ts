import { execFile } from 'node:child_process';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Agent, TurnEndReason } from '@anvil/core';
import { runShell } from '@anvil/tools';
import type { EvalTask } from './task.js';

const exec = promisify(execFile);

/** What one run of one task measured. */
export interface TaskResult {
  id: string;
  domain: string;
  passed: boolean;
  /** How the agent's turn ended, or "timeout" / "error". */
  ended: TurnEndReason | 'timeout' | 'error';
  error?: string;
  steps: number;
  toolCalls: number;
  toolErrors: number;
  /** edit_file calls that could not be applied. */
  editFailures: number;
  /** Test runs the agent started itself or Anvil started for it. */
  testRuns: number;
  filesChanged: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  /** End of the check command's output, for failures. */
  checkOutput: string;
  /** End of the agent's final answer. */
  answer: string;
  /** The project directory, kept when asked for. */
  workDir?: string;
}

export interface RunTaskOptions {
  /** Build an agent for a project directory (see @anvil/cli createAgentSession). */
  createAgent(cwd: string): Promise<Agent>;
  /** Keep the project directory afterwards for inspection. */
  keep?: boolean;
  /** Override the task's own timeout (tests). */
  timeoutMs?: number;
  log?: (line: string) => void;
}

const GIT = [
  '-c',
  'user.name=Anvil Evals',
  '-c',
  'user.email=evals@localhost',
  '-c',
  'commit.gpgsign=false',
];

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await exec('git', [...GIT, ...args], { cwd });
  return stdout;
}

const tail = (text: string, chars: number) =>
  text.length <= chars ? text.trim() : `…${text.slice(-chars).trim()}`;

export async function runTask(task: EvalTask, options: RunTaskOptions): Promise<TaskResult> {
  const work = await mkdtemp(join(tmpdir(), `anvil-eval-${task.id}-`));
  await cp(join(task.dir, 'repo'), work, { recursive: true });
  await git(work, ['init', '-q']);
  await git(work, ['add', '-A']);
  await git(work, ['commit', '-q', '-m', 'task start']);

  const result: TaskResult = {
    id: task.id,
    domain: task.domain,
    passed: false,
    ended: 'error',
    steps: 0,
    toolCalls: 0,
    toolErrors: 0,
    editFailures: 0,
    testRuns: 0,
    filesChanged: 0,
    inputTokens: 0,
    outputTokens: 0,
    durationMs: 0,
    checkOutput: '',
    answer: '',
  };
  const started = performance.now();
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? task.timeout_minutes * 60_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let answer = '';
  try {
    const agent = await options.createAgent(work);
    for await (const event of agent.run(task.prompt, controller.signal)) {
      switch (event.type) {
        case 'step_start':
          result.steps = event.step;
          answer = '';
          break;
        case 'text':
          answer += event.delta;
          break;
        case 'tool_call':
          result.toolCalls++;
          options.log?.(`  ${task.id}: ${event.call.name}`);
          break;
        case 'tool_result':
          if (event.status === 'error') result.toolErrors++;
          if (event.status === 'error' && event.call.name === 'edit_file') result.editFailures++;
          if (event.call.name === 'run_tests' && event.status !== 'denied') result.testRuns++;
          break;
        case 'usage':
          result.inputTokens += event.usage.inputTokens;
          result.outputTokens += event.usage.outputTokens;
          break;
        case 'turn_end':
          result.ended = controller.signal.aborted ? 'timeout' : event.reason;
          if (event.message) result.error = event.message;
          break;
        default:
      }
    }
  } catch (error) {
    result.ended = 'error';
    result.error = (error as Error).message;
  } finally {
    clearTimeout(timer);
  }
  result.durationMs = Math.round(performance.now() - started);
  result.answer = tail(answer, 600);

  const status = await git(work, ['status', '--porcelain', '--untracked-files=all']);
  result.filesChanged = status.split('\n').filter((line) => line.trim() !== '').length;

  // Add the hidden tests and decide.
  const hidden = join(task.dir, 'hidden');
  const hasHidden = await readdir(hidden).then(
    () => true,
    () => false,
  );
  if (hasHidden) await cp(hidden, join(work, '.eval-hidden'), { recursive: true });
  const check = await runShell(task.check, {
    cwd: work,
    timeoutMs: 120_000,
    signal: new AbortController().signal,
  });
  // `node --test` exits 0 when its pattern matches no files: no tests is a fail.
  const ranNothing = ranNoTests(check.output);
  result.passed = check.exitCode === 0 && !check.timedOut && !ranNothing;
  result.checkOutput = tail(
    ranNothing ? `The check ran no tests.\n${check.output}` : check.output,
    1500,
  );

  if (options.keep) result.workDir = work;
  else await rm(work, { recursive: true, force: true });
  return result;
}

/** Whether a test runner's output says it found no tests (node --test, unittest, pytest). */
export function ranNoTests(output: string): boolean {
  return (
    /^# tests 0\s*$/m.test(output) ||
    /^Ran 0 tests\b/m.test(output) ||
    /\bno tests ran\b/i.test(output)
  );
}
