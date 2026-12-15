import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/**
 * An eval task is a directory:
 *
 *   task.json   what to ask and how to check it
 *   repo/       the project the agent works in (copied to a temp dir)
 *   hidden/     tests added only after the agent finishes, so it cannot
 *               tailor the code to them (copied to .eval-hidden/)
 *
 * The check command runs in the project after the hidden files are added;
 * exit code 0 is a pass.
 */

export const DOMAINS = ['web', 'backend', 'game', 'general'] as const;
export type Domain = (typeof DOMAINS)[number];

const TaskFile = z.strictObject({
  title: z.string().min(1),
  domain: z.enum(DOMAINS),
  language: z.string().min(1),
  /** The request, written the way a user would type it. */
  prompt: z.string().min(1),
  /** Decides pass or fail, e.g. "node --test .eval-hidden/". */
  check: z.string().min(1),
  /** Minutes the agent may work before the run is stopped. */
  timeout_minutes: z.number().positive().default(30),
});

export interface EvalTask extends z.infer<typeof TaskFile> {
  id: string;
  dir: string;
}

/** The task suite shipped with Anvil. */
export function builtinTasksDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'tasks');
}

export async function loadTasks(dir = builtinTasksDir(), only?: string[]): Promise<EvalTask[]> {
  const tasks: EvalTask[] = [];
  for (const id of (await readdir(dir)).sort()) {
    const taskDir = join(dir, id);
    if (!(await stat(taskDir)).isDirectory()) continue;
    if (only && only.length > 0 && !only.some((pattern) => id.includes(pattern))) continue;
    let parsed;
    try {
      parsed = TaskFile.parse(JSON.parse(await readFile(join(taskDir, 'task.json'), 'utf8')));
    } catch (error) {
      throw new Error(`Invalid eval task ${id}: ${(error as Error).message}`, { cause: error });
    }
    tasks.push({ ...parsed, id, dir: taskDir });
  }
  return tasks;
}
