import { describe, expect, it } from 'vitest';
import {
  delegateResult,
  delegateTool,
  orchestratorSystemPrompt,
  orchestratorTools,
  parseReview,
  reviewerTools,
  specialistSystemPrompt,
  type SubAgentResult,
} from '../src/index.js';
import { builtinTools } from '@anvil/tools';

const env = { cwd: '/p', os: 'Linux', shell: 'bash', date: '2026-01-01' };

function result(overrides: Partial<SubAgentResult> = {}): SubAgentResult {
  return {
    answer: 'Added the route.',
    ended: 'done',
    diffs: [],
    toolCalls: 3,
    toolErrors: 0,
    testsRun: false,
    testsPassed: false,
    ...overrides,
  };
}

describe('prompts', () => {
  it('builds specialist prompts from the coder prompt, a domain and the assignment', () => {
    const web = specialistSystemPrompt('web', env, { repoMap: 'src/a.ts' });
    expect(web).toMatch(/^You are Anvil, an autonomous coding agent/);
    expect(web).toContain('# Repository map');
    expect(web).toContain('# Your speciality: web front end');
    expect(web.trimEnd()).toMatch(/anything you could not do and why\.$/);
    expect(specialistSystemPrompt('general', env)).not.toContain('Your speciality');
  });

  it('gives the orchestrator its own prompt and no edit tools', () => {
    expect(orchestratorSystemPrompt(env)).toMatch(/^You are Anvil, the lead of a small team/);
    const names = (tools: { name: string }[]) => tools.map((t) => t.name);
    expect(names(orchestratorTools(builtinTools()))).toEqual([
      'list_dir',
      'read_file',
      'glob',
      'grep',
      'run_tests',
      'ask_user',
      'update_todos',
    ]);
    expect(names(reviewerTools(builtinTools()))).toEqual(['list_dir', 'read_file', 'glob', 'grep']);
  });
});

describe('delegate', () => {
  it('maps the names models use to the specialists', () => {
    const tool = delegateTool(async () => result());
    expect(tool.input.parse({ agent: 'Frontend', task: 'x' })).toEqual({ agent: 'web', task: 'x' });
    expect(tool.input.parse({ agent: 'API', task: 'x' })).toMatchObject({ agent: 'backend' });
    expect(tool.input.safeParse({ agent: 'chef', task: 'x' }).success).toBe(false);
  });

  it('reports files, tests and the answer, and marks tested changes', () => {
    const diffs = [
      { path: 'a.ts', diff: '', added: 2, removed: 1, isNew: false },
      { path: 'a.ts', diff: '', added: 1, removed: 0, isNew: false },
      { path: 'b.ts', diff: '', added: 5, removed: 0, isNew: true },
    ];
    const ok = delegateResult('backend', result({ diffs, testsRun: true, testsPassed: true }));
    expect(ok.content).toBe(
      'The backend specialist finished after 3 tool calls.\nFiles changed: a.ts (+3 -1), b.ts (new).\nThe tests passed after its last change.\nIts report:\nAdded the route.',
    );
    expect(ok).toMatchObject({ tested: true, summary: 'backend: finished, 2 files changed' });
    expect(ok.isError).toBeUndefined();

    const stuck = delegateResult('game', result({ ended: 'stuck', diffs, testsRun: true }));
    expect(stuck.content).toMatch(
      /^The game specialist stopped before finishing: it kept repeating/,
    );
    expect(stuck.content).toContain('The tests FAILED after its last change.');
    expect(stuck).toMatchObject({ isError: true, diffs });
    expect(stuck.tested).toBeUndefined();
  });
});

describe('parseReview', () => {
  it('blocks only on CHANGES with listed problems', () => {
    expect(parseReview('- a.ts:3: off by one. Fix: use <=.\nVERDICT: CHANGES')).toEqual({
      approved: false,
      report: 'The reviewer found problems:\n- a.ts:3: off by one. Fix: use <=.',
    });
    expect(parseReview('VERDICT: APPROVE')).toEqual({
      approved: true,
      report: 'The reviewer approved the change.',
    });
    expect(parseReview('Looks wrong somehow.\nVERDICT: CHANGES').approved).toBe(true);
    expect(parseReview('- a.ts:1: nit\n**VERDICT: APPROVE**').report).toBe(
      'The reviewer approved the change, with notes:\n- a.ts:1: nit',
    );
    expect(parseReview('', 'max_steps')).toEqual({
      approved: true,
      report: 'The review did not finish (it ran out of steps), so nothing was checked.',
    });
  });
});
