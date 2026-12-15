import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentSession } from '@anvil/cli';
import {
  ConfigSchema,
  scriptedCall,
  ScriptedProvider,
  scriptedText,
  type ModelProfile,
  type ScriptStep,
} from '@anvil/core';
import { describe, expect, it } from 'vitest';
import { loadTasks, markdownReport, ranNoTests, runTask } from '../src/index.js';

const profile: ModelProfile = {
  contextWindow: 16_384,
  maxOutputTokens: 1024,
  temperature: 0.2,
  toolMode: 'text',
  editFormat: 'search_replace',
  tier: 'small',
  reasoning: 'none',
};

async function agentFor(script: ScriptStep[]) {
  const home = await mkdtemp(join(tmpdir(), 'anvil-evals-home-'));
  const provider = new ScriptedProvider(script);
  return (cwd: string) =>
    createAgentSession({
      choice: { providerId: 'scripted', provider, model: 'scripted', profile },
      config: ConfigSchema.parse({ checkpoints: { enabled: false }, repo_map: { enabled: false } }),
      cwd,
      home,
      approver: async () => ({ kind: 'yes' }),
    }).then((session) => session.agent);
}

const [task] = await loadTasks(undefined, ['game-pause-state']);

describe('runTask', () => {
  it('runs the agent in a copy of the project and passes when the hidden tests pass', async () => {
    const createAgent = await agentFor([
      [scriptedCall('read_file', { path: 'src/game-state.js' })],
      [
        scriptedCall('edit_file', {
          path: 'src/game-state.js',
          search: "  playing: { die: 'gameover' },",
          replace:
            "  playing: { die: 'gameover', pause: 'paused' },\n  paused: { resume: 'playing', quit: 'menu' },",
        }),
      ],
      [scriptedText('Added the paused state.')],
      // Anvil runs the tests itself after the change, then the model is done.
    ]);
    const result = await runTask(task!, { createAgent });
    expect(result).toMatchObject({
      id: 'game-pause-state',
      passed: true,
      ended: 'done',
      toolCalls: 3,
      editFailures: 0,
      testRuns: 1,
      filesChanged: 1,
      answer: 'Added the paused state.',
    });
    expect(result.workDir).toBeUndefined();
  });

  it('fails when the agent does not solve the task, and reports why', async () => {
    const createAgent = await agentFor([[scriptedText('I could not find the file.')]]);
    const result = await runTask(task!, { createAgent });
    expect(result.passed).toBe(false);
    expect(result.filesChanged).toBe(0);
    expect(result.checkOutput).toMatch(/fail/i);
    const report = markdownReport(
      {
        model: 'scripted',
        provider: 'test',
        tier: 'small',
        toolMode: 'text',
        startedAt: 'now',
        repeat: 1,
      },
      [result],
    );
    expect(report).toContain('**Passed: 0/1 (0%)**');
    expect(report).toContain('| game-pause-state | **fail** | done |');
    expect(report).toContain('### game-pause-state (done)');
    // The scripted provider reports no usage, like llama-cpp-python's stream.
    expect(report).toContain('tokens: not reported by the server');
  });
});

describe('ranNoTests', () => {
  it('recognises a test run that found nothing', () => {
    expect(ranNoTests('ℹ tests 0\n')).toBe(false);
    expect(ranNoTests('# tests 0\n# suites 0\n# pass 0\n')).toBe(true);
    expect(ranNoTests('# tests 3\n# pass 3\n')).toBe(false);
    expect(ranNoTests('\n----\nRan 0 tests in 0.000s\n\nNO TESTS RAN\n')).toBe(true);
    expect(ranNoTests('Ran 2 tests in 0.01s\n\nOK\n')).toBe(false);
    expect(ranNoTests('============ no tests ran in 0.01s ============')).toBe(true);
  });
});
