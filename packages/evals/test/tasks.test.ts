import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runShell } from '@anvil/tools';
import { describe, expect, it } from 'vitest';
import { DOMAINS, loadTasks } from '../src/index.js';

/**
 * The suite's own integrity: every task's check fails on the project as
 * shipped (so the task is not already solved) and passes once its reference
 * solution is applied (so the task is solvable and the hidden tests are right).
 */

const tasks = await loadTasks();
const hasPython = (() => {
  try {
    execFileSync('python3', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

async function check(taskDir: string, command: string, withSolution: boolean): Promise<boolean> {
  const work = await mkdtemp(join(tmpdir(), 'anvil-task-check-'));
  try {
    await cp(join(taskDir, 'repo'), work, { recursive: true });
    if (withSolution) await cp(join(taskDir, 'solution'), work, { recursive: true });
    await cp(join(taskDir, 'hidden'), join(work, '.eval-hidden'), { recursive: true });
    const result = await runShell(command, {
      cwd: work,
      timeoutMs: 60_000,
      signal: new AbortController().signal,
    });
    return result.exitCode === 0;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

describe('eval task suite', () => {
  it('has 20 tasks across every domain', () => {
    expect(tasks).toHaveLength(20);
    for (const domain of DOMAINS) expect(tasks.some((t) => t.domain === domain)).toBe(true);
  });

  for (const task of tasks) {
    const skip = task.language === 'python' && !hasPython;
    it.skipIf(skip)(
      `${task.id}: fails as shipped, passes with the reference solution`,
      async () => {
        expect(await check(task.dir, task.check, false)).toBe(false);
        expect(await check(task.dir, task.check, true)).toBe(true);
      },
    );
  }
});
