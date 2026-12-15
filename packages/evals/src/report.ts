import type { TaskResult } from './runner.js';

export interface RunInfo {
  model: string;
  provider: string;
  tier: string;
  toolMode: string;
  startedAt: string;
  repeat: number;
  /** "single" or "multi" (agent.multi_agent as resolved), and agent.reviewer. */
  agents?: string;
  reviewer?: string;
  /** Per-task limit when it overrides the tasks' own. */
  timeoutMinutes?: number;
  /** Anything else worth recording, e.g. "single-agent". */
  notes?: string;
}

const pct = (n: number, d: number) => (d === 0 ? '–' : `${Math.round((n / d) * 100)}%`);
const minutes = (ms: number) => `${(ms / 60_000).toFixed(1)}m`;

/** A Markdown report: totals, per-domain pass rates, then one row per run. */
export function markdownReport(info: RunInfo, results: TaskResult[]): string {
  const passed = results.filter((r) => r.passed).length;
  const lines: string[] = [
    `# Eval report: ${info.model}`,
    '',
    `- Provider: ${info.provider}; tier ${info.tier}; tool calls: ${info.toolMode}`,
    ...(info.agents ? [`- Agents: ${info.agents}; reviewer: ${info.reviewer ?? 'auto'}`] : []),
    `- Started: ${info.startedAt}; runs per task: ${info.repeat}${info.timeoutMinutes !== undefined ? `; limit ${info.timeoutMinutes} min per task` : ''}${info.notes ? `; ${info.notes}` : ''}`,
    `- **Passed: ${passed}/${results.length} (${pct(passed, results.length)})**`,
    `- Total time: ${minutes(results.reduce((s, r) => s + r.durationMs, 0))}; ${tokens(results)}`,
    '',
    '| Domain | Passed |',
    '| --- | --- |',
  ];
  const domains = [...new Set(results.map((r) => r.domain))].sort();
  for (const domain of domains) {
    const runs = results.filter((r) => r.domain === domain);
    const ok = runs.filter((r) => r.passed).length;
    lines.push(`| ${domain} | ${ok}/${runs.length} (${pct(ok, runs.length)}) |`);
  }
  lines.push(
    '',
    '| Task | Result | Ended | Steps | Tool calls | Errors | Edit fails | Test runs | Files | Time |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const r of results) {
    lines.push(
      `| ${r.id} | ${r.passed ? 'pass' : '**fail**'} | ${r.ended} | ${r.steps} | ${r.toolCalls} | ${r.toolErrors} | ${r.editFailures} | ${r.testRuns} | ${r.filesChanged} | ${minutes(r.durationMs)} |`,
    );
  }
  const failures = results.filter((r) => !r.passed);
  if (failures.length > 0) {
    lines.push('', '## Failures', '');
    for (const r of failures) {
      lines.push(`### ${r.id} (${r.ended})`, '');
      if (r.error) lines.push(`${r.error}`, '');
      lines.push('```', r.checkOutput.slice(-800), '```', '');
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Token totals, or a note when the server reported none (llama-cpp-python's stream does not). */
function tokens(results: TaskResult[]): string {
  const input = results.reduce((s, r) => s + r.inputTokens, 0);
  const output = results.reduce((s, r) => s + r.outputTokens, 0);
  return input + output === 0
    ? 'tokens: not reported by the server'
    : `tokens in/out: ${input}/${output}`;
}
