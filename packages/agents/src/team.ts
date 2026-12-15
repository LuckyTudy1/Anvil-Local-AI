import {
  defineTool,
  type Agent,
  type AnyTool,
  type FileDiff,
  type ReviewOutcome,
  type ToolCall,
  type ToolResult,
  type TurnEndReason,
} from '@anvil/core';
import { z } from 'zod';
import {
  coderSystemPrompt,
  describeOs,
  describeShell,
  withProjectContext,
  type PromptContext,
  type PromptEnvironment,
} from './coder.js';
import { renderPrompt } from './prompts.js';

/**
 * Multi-agent work (M4, D-022). The lead agent (the orchestrator) reads the
 * project and hands self-contained sub-tasks to specialists with the
 * delegate tool. Each specialist is an ordinary coding agent with a fresh
 * context and a domain section in its prompt. A read-only reviewer checks
 * finished changes. All of them share the session's model, sandbox,
 * permissions and approvals.
 */

export const SPECIALISTS = ['web', 'backend', 'game', 'general'] as const;
export type Specialist = (typeof SPECIALISTS)[number];

/** Names models use for the specialists, mapped to the real ones. */
const SPECIALIST_ALIASES: Record<string, Specialist> = {
  frontend: 'web',
  'front-end': 'web',
  ui: 'web',
  html: 'web',
  css: 'web',
  server: 'backend',
  'back-end': 'backend',
  api: 'backend',
  database: 'backend',
  db: 'backend',
  cli: 'backend',
  games: 'game',
  gamedev: 'game',
  coder: 'general',
  code: 'general',
  default: 'general',
  generalist: 'general',
};

function toSpecialist(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  return SPECIALIST_ALIASES[key] ?? key;
}

function environment(env: PromptEnvironment): Record<string, string> {
  return {
    os: env.os ?? describeOs(),
    shell: env.shell ?? describeShell(),
    cwd: env.cwd,
    date: env.date ?? new Date().toISOString().slice(0, 10),
  };
}

/** The lead agent's prompt in multi-agent mode. */
export function orchestratorSystemPrompt(
  env: PromptEnvironment,
  context: PromptContext = {},
): string {
  return withProjectContext(renderPrompt('orchestrator', environment(env)), context);
}

/** A specialist: the coding agent's prompt, its domain, and how to report back. */
export function specialistSystemPrompt(
  specialist: Specialist,
  env: PromptEnvironment,
  context: PromptContext = {},
): string {
  const domain = specialist === 'general' ? '' : `\n${renderPrompt(specialist)}`;
  return `${coderSystemPrompt(env, context)}${domain}\n${renderPrompt('subagent')}`;
}

/** The reviewer sees project instructions but not the repo map: the diff is its focus. */
export function reviewerSystemPrompt(env: PromptEnvironment, instructions?: string): string {
  const vars = environment(env);
  return withProjectContext(
    renderPrompt('reviewer', { os: vars.os!, cwd: vars.cwd! }),
    instructions ? { instructions } : {},
  );
}

/** Tools for the lead: look, test, keep a list, ask, delegate. It cannot edit. */
export function orchestratorTools(all: readonly AnyTool[]): AnyTool[] {
  return all.filter(
    (tool) => tool.kind === 'read' || tool.kind === 'meta' || tool.name === 'run_tests',
  );
}

/** Tools for the reviewer: read-only. */
export function reviewerTools(all: readonly AnyTool[]): AnyTool[] {
  return all.filter((tool) => tool.kind === 'read');
}

export interface SubAgentResult {
  /** The sub-agent's final answer. */
  answer: string;
  ended: TurnEndReason;
  message?: string;
  /** Every change it made, in order. */
  diffs: FileDiff[];
  toolCalls: number;
  toolErrors: number;
  /** Whether it ran the tests after its last change, and whether they passed. */
  testsRun: boolean;
  testsPassed: boolean;
}

export interface SubAgentRunOptions {
  signal: AbortSignal;
  /** One line per tool call, for the UI. */
  onOutput?: (chunk: string) => void;
}

/** Run one task on a sub-agent and collect what it did. */
export async function runSubAgent(
  agent: Agent,
  task: string,
  options: SubAgentRunOptions,
): Promise<SubAgentResult> {
  const diffs: FileDiff[] = [];
  let toolCalls = 0;
  let toolErrors = 0;
  let testsRun = false;
  let testsPassed = false;
  let ended: TurnEndReason = 'done';
  let message: string | undefined;
  for await (const event of agent.run(task, options.signal)) {
    if (event.type === 'tool_result') {
      toolCalls++;
      const failed = event.status !== 'ok';
      if (failed) toolErrors++;
      const changed = event.result.diffs ?? [];
      if (changed.length > 0) {
        diffs.push(...changed);
        testsRun = event.result.tested === true;
        testsPassed = testsRun;
      }
      if (event.call.name === 'run_tests') {
        testsRun = true;
        testsPassed = !failed;
      }
      const detail = failed ? ` — ${firstLine(event.result.content)}` : '';
      options.onOutput?.(`${failed ? '✗' : '✓'} ${describeSubCall(event.call)}${detail}\n`);
    } else if (event.type === 'notice' && event.level !== 'info') {
      options.onOutput?.(`! ${event.message}\n`);
    } else if (event.type === 'turn_end') {
      ended = event.reason;
      message = event.message;
    }
  }
  const final = agent.messages.findLast((m) => m.role === 'assistant');
  return {
    answer: final?.content.trim() ?? '',
    ended,
    ...(message ? { message } : {}),
    diffs,
    toolCalls,
    toolErrors,
    testsRun,
    testsPassed,
  };
}

function describeSubCall(call: ToolCall): string {
  for (const key of ['path', 'pattern', 'command', 'name', 'agent']) {
    const value = call.arguments[key];
    if (typeof value === 'string' && value !== '') return `${call.name} ${oneLine(value, 70)}`;
  }
  return call.name;
}

function firstLine(text: string): string {
  return oneLine(text.split('\n')[0] ?? '', 100);
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const STOP_REASONS: Record<TurnEndReason, string> = {
  done: 'finished',
  max_steps: 'it ran out of steps',
  aborted: 'the user interrupted',
  denied: 'the user declined one of its actions',
  stuck: 'it kept repeating a failing action',
  error: 'the model server failed',
};

/** Files changed, merged per path: "src/a.ts (+3 -1), src/b.ts (new)". */
function changedFiles(diffs: readonly FileDiff[]): string[] {
  const byPath = new Map<string, { added: number; removed: number; isNew: boolean }>();
  for (const diff of diffs) {
    const entry = byPath.get(diff.path) ?? { added: 0, removed: 0, isNew: diff.isNew };
    entry.added += diff.added;
    entry.removed += diff.removed;
    byPath.set(diff.path, entry);
  }
  return [...byPath].map(([path, e]) =>
    e.isNew ? `${path} (new)` : `${path} (+${e.added} -${e.removed})`,
  );
}

/** What the lead model reads back from a delegated task. */
export function delegateResult(specialist: Specialist, result: SubAgentResult): ToolResult {
  const files = changedFiles(result.diffs);
  const status =
    result.ended === 'done'
      ? `The ${specialist} specialist finished after ${result.toolCalls} tool calls.`
      : `The ${specialist} specialist stopped before finishing: ${STOP_REASONS[result.ended]}${result.message ? ` (${result.message})` : ''}.`;
  const tests = !result.testsRun
    ? 'It did not run the tests after its last change.'
    : result.testsPassed
      ? 'The tests passed after its last change.'
      : 'The tests FAILED after its last change.';
  const content = [
    status,
    files.length > 0 ? `Files changed: ${files.join(', ')}.` : 'No files were changed.',
    ...(result.diffs.length > 0 ? [tests] : []),
    `Its report:\n${result.answer || '(no report)'}`,
  ].join('\n');
  return {
    content,
    summary: `${specialist}: ${STOP_REASONS[result.ended]}, ${files.length} file${files.length === 1 ? '' : 's'} changed`,
    ...(result.ended === 'done' ? {} : { isError: true }),
    ...(result.diffs.length > 0 ? { diffs: result.diffs } : {}),
    ...(result.testsRun && result.testsPassed ? { tested: true } : {}),
  };
}

export type DelegateRunner = (
  specialist: Specialist,
  task: string,
  options: SubAgentRunOptions,
) => Promise<SubAgentResult>;

/** The lead's tool for handing a sub-task to a specialist. */
export function delegateTool(run: DelegateRunner): AnyTool {
  return defineTool({
    name: 'delegate',
    description:
      'Hand one self-contained sub-task to a specialist agent, which edits files, runs the tests and reports back. It starts with an empty context and cannot see this conversation, so put everything it needs in task: the goal, the files and names involved, constraints, and how to check the result. Specialists: web (HTML, CSS, browser code, UI components), backend (servers, APIs, databases, CLIs), game (game loops, entities, physics, input), general (anything else).',
    input: z.object({
      agent: z.preprocess(toSpecialist, z.enum(SPECIALISTS)).describe('Which specialist'),
      task: z.string().min(1).describe('The complete sub-task description'),
    }),
    kind: 'meta',
    tier: 'core',
    example: {
      agent: 'backend',
      task: 'In src/server.js, add a GET /health route that returns {"status":"ok"} with status 200. Follow the style of the existing routes. Run the tests with npm test and make sure they pass.',
    },
    argAliases: {
      specialist: 'agent',
      role: 'agent',
      type: 'agent',
      subagent_type: 'agent',
      agent_type: 'agent',
      prompt: 'task',
      instructions: 'task',
      subtask: 'task',
    },
    nameAliases: ['delegate_task', 'spawn_agent', 'subagent', 'dispatch_agent', 'handoff'],
    rawParams: ['task'],
    prepare(input, ctx) {
      return Promise.resolve({
        preview: { title: `Delegate to the ${input.agent} specialist: ${oneLine(input.task, 80)}` },
        // The specialist's edits happen inside this call: take the checkpoint first.
        writes: true,
        async run() {
          const result = await run(input.agent, input.task, {
            signal: ctx.signal,
            ...(ctx.onOutput ? { onOutput: ctx.onOutput } : {}),
          });
          return delegateResult(input.agent, result);
        },
      });
    },
  });
}

/** The reviewer's task: the user's request and the change. */
export function reviewTask(request: string, diff: string): string {
  return [
    'The user asked the coding agent:',
    '<request>',
    request.trim(),
    '</request>',
    '',
    'The agent made this change:',
    '<diff>',
    diff.trim(),
    '</diff>',
    '',
    'Review it. Read the changed files if you need more context.',
  ].join('\n');
}

/** Build the diff text from per-edit diffs when no checkpoint diff is available. */
export function diffText(diffs: readonly FileDiff[]): string {
  return diffs
    .map((d) => `--- ${d.isNew ? '/dev/null' : `a/${d.path}`}\n+++ b/${d.path}\n${d.diff}`)
    .join('\n');
}

const VERDICT = /VERDICT:\s*\**\s*(APPROVE|CHANGES)/gi;
const PROBLEM = /^\s*[-*]\s+\S/;

/**
 * Turn the reviewer's reply into an outcome. Only a CHANGES verdict with at
 * least one listed problem blocks; a malformed reply never does, since a
 * review that cannot be read is not evidence of a bug.
 */
export function parseReview(answer: string, ended: TurnEndReason = 'done'): ReviewOutcome {
  if (ended !== 'done') {
    return {
      approved: true,
      report: `The review did not finish (${STOP_REASONS[ended]}), so nothing was checked.`,
    };
  }
  const verdict = [...answer.matchAll(VERDICT)].at(-1)?.[1]?.toUpperCase();
  const findings = answer
    .split('\n')
    .filter((line) => !/VERDICT:/i.test(line))
    .join('\n')
    .trim();
  const problems = findings.split('\n').filter((line) => PROBLEM.test(line));
  if (verdict === 'CHANGES' && problems.length > 0) {
    return { approved: false, report: `The reviewer found problems:\n${problems.join('\n')}` };
  }
  return {
    approved: true,
    report:
      problems.length > 0
        ? `The reviewer approved the change, with notes:\n${problems.join('\n')}`
        : 'The reviewer approved the change.',
  };
}
