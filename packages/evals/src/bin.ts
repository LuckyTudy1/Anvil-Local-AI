#!/usr/bin/env node
// pnpm eval [--provider id] [--model name] [--tasks a,b] [--repeat n] [--timeout minutes]
//           [--agents single|multi] [--reviewer auto|always|never]
//           [--out dir] [--keep] [--notes text]
//
// Runs the task suite against a local model and writes results.json and
// report.md. Every action is approved automatically: each task runs in a
// throwaway copy of its project, and hard-denied commands stay denied.

import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createAgentSession, resolveModelChoice, type AgentSession } from '@anvil/cli';
import { ConfigSchema, loadConfig } from '@anvil/core';
import { markdownReport } from './report.js';
import { runTask, type TaskResult } from './runner.js';
import { loadTasks } from './task.js';

const { values } = parseArgs({
  options: {
    provider: { type: 'string' },
    model: { type: 'string', short: 'm' },
    tasks: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    timeout: { type: 'string' },
    agents: { type: 'string' },
    reviewer: { type: 'string' },
    out: { type: 'string' },
    keep: { type: 'boolean', default: false },
    notes: { type: 'string' },
  },
});

const loaded = await loadConfig({
  projectRoot: process.cwd(),
  overrides: {
    ...(values.model !== undefined ? { model: values.model } : {}),
    ...(values.provider !== undefined ? { provider: values.provider } : {}),
  },
});
const choice = await resolveModelChoice(loaded, { info: (line) => console.error(line) });
const AGENTS = { single: 'off', multi: 'on' } as const;
if (values.agents !== undefined && !(values.agents in AGENTS)) {
  console.error('--agents must be single or multi.');
  process.exit(2);
}
if (values.reviewer !== undefined && !['auto', 'always', 'never'].includes(values.reviewer)) {
  console.error('--reviewer must be auto, always or never.');
  process.exit(2);
}
// Evals must not touch the user's sessions or checkpoints.
const config = ConfigSchema.parse({
  ...loaded.config,
  agent: {
    ...loaded.config.agent,
    ...(values.agents !== undefined
      ? { multi_agent: AGENTS[values.agents as keyof typeof AGENTS] }
      : {}),
    ...(values.reviewer !== undefined ? { reviewer: values.reviewer } : {}),
  },
  checkpoints: { enabled: false },
  sessions: { save: false },
});
const tasks = await loadTasks(undefined, values.tasks?.split(',').filter(Boolean));
const repeat = Math.max(1, Number(values.repeat) || 1);
// Per-task limit in minutes, overriding each task's own timeout_minutes.
const timeoutMinutes = values.timeout !== undefined ? Number(values.timeout) : undefined;
if (timeoutMinutes !== undefined && !(timeoutMinutes > 0)) {
  console.error('--timeout must be a positive number of minutes.');
  process.exit(2);
}
const startedAt = new Date().toISOString();
const outDir = resolve(
  values.out ??
    join(
      'evals-results',
      `${startedAt.replace(/[:.]/g, '-')}-${choice.model.replace(/[^\w.-]+/g, '_')}`,
    ),
);
await mkdir(outDir, { recursive: true });

console.error(
  `Running ${tasks.length} task(s) × ${repeat} with ${choice.model} via ${choice.providerId}; results in ${outDir}`,
);
const results: TaskResult[] = [];
const info = {
  model: choice.model,
  provider: choice.providerId,
  tier: choice.profile.tier,
  toolMode: choice.profile.toolMode,
  // The effective mode, as createAgentSession resolves "auto".
  agents:
    config.agent.multi_agent === 'on' ||
    (config.agent.multi_agent === 'auto' && choice.profile.tier === 'large')
      ? 'multi'
      : 'single',
  reviewer: config.agent.reviewer,
  startedAt,
  repeat,
  ...(timeoutMinutes !== undefined ? { timeoutMinutes } : {}),
  ...(values.notes ? { notes: values.notes } : {}),
};
for (let round = 1; round <= repeat; round++) {
  for (const task of tasks) {
    console.error(`▶ ${task.id}${repeat > 1 ? ` (run ${round})` : ''}: ${task.title}`);
    let session: AgentSession | undefined;
    const result = await runTask(task, {
      keep: values.keep,
      ...(timeoutMinutes !== undefined ? { timeoutMs: timeoutMinutes * 60_000 } : {}),
      log: (line) => console.error(line),
      createAgent: async (cwd) => {
        session = await createAgentSession({
          choice,
          config,
          cwd,
          home: loaded.home,
          approver: async () => ({ kind: 'yes' }),
          askUser: async () =>
            'Nobody can answer questions during this run. Make a sensible choice and continue.',
        });
        return session.agent;
      },
    });
    await session?.close();
    results.push(result);
    console.error(
      `  ${result.passed ? '✔ pass' : '✘ fail'} (${result.ended}, ${result.steps} steps, ${(result.durationMs / 1000).toFixed(0)}s)` +
        (result.workDir ? ` kept in ${result.workDir}` : ''),
    );
    // Write as we go: a long run is still useful if it is interrupted.
    await writeFile(join(outDir, 'results.json'), JSON.stringify({ info, results }, null, 2));
    await writeFile(join(outDir, 'report.md'), markdownReport(info, results));
  }
}
const passed = results.filter((r) => r.passed).length;
console.error(`\nPassed ${passed}/${results.length}. Report: ${join(outDir, 'report.md')}`);
