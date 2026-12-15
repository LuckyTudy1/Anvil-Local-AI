import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import {
  ConfigSchema,
  scriptedCall,
  ScriptedProvider,
  scriptedText,
  type ModelProfile,
  type ScriptStep,
} from '@anvil/core';
import { createAgentSession } from '../src/session.js';
import { App } from '../src/ui/app.js';
import { UiController } from '../src/ui/controller.js';

const profile: ModelProfile = {
  contextWindow: 8192,
  maxOutputTokens: 1024,
  temperature: 0.2,
  toolMode: 'text',
  editFormat: 'search_replace',
  tier: 'small',
  reasoning: 'none',
};

async function mount(script: ScriptStep[]) {
  const root = await mkdtemp(join(tmpdir(), 'anvil-app-'));
  const home = await mkdtemp(join(tmpdir(), 'anvil-home-'));
  const ref: { c?: UiController } = {};
  const session = await createAgentSession({
    choice: {
      providerId: 'scripted',
      provider: new ScriptedProvider(script),
      model: 'tiny-coder',
      profile,
    },
    config: ConfigSchema.parse({}),
    cwd: root,
    home,
    approver: (r) => ref.c!.approver(r),
  });
  const controller = new UiController(session);
  ref.c = controller;
  const app = render(<App controller={controller} showReasoning />);
  return { app, controller, root: session.sandbox.root };
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function until(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('timed out waiting for the UI');
    await tick(10);
  }
}

describe('App', () => {
  it('shows the prompt, status bar and a finished reply', async () => {
    const { app, controller } = await mount([[scriptedText('All **done**: `x` works.')]]);
    expect(app.lastFrame()).toContain('Ask Anvil to do something, or /help');
    expect(app.lastFrame()).toContain('tiny-coder');
    app.stdin.write('hello');
    await tick();
    app.stdin.write('\r');
    await controller.idle();
    await tick();
    const frame = app.frames.join('\n');
    expect(frame).toContain('› hello');
    expect(frame).toContain('All done: x works.');
    app.unmount();
  });

  it('renders the approval prompt with a diff and approves with y', async () => {
    const { app, controller, root } = await mount([
      [scriptedCall('write_file', { path: 'notes.md', content: '# Notes\n' })],
      [scriptedText('Created.')],
    ]);
    app.stdin.write('write notes');
    await tick();
    app.stdin.write('\r');
    await until(() => controller.getState().approval !== undefined);
    await tick();
    const frame = app.lastFrame()!;
    expect(frame).toContain('notes.md');
    expect(frame).toContain('+# Notes');
    expect(frame).toMatch(/y yes · a yes, and don't ask again/);
    app.stdin.write('y');
    await controller.idle();
    expect(await readFile(join(root, 'notes.md'), 'utf8')).toBe('# Notes\n');
    app.unmount();
  });

  it('collects feedback after n', async () => {
    const { app, controller } = await mount([
      [scriptedCall('write_file', { path: 'a.txt', content: 'a' })],
      [scriptedText('ok')],
    ]);
    app.stdin.write('go');
    await tick();
    app.stdin.write('\r');
    await until(() => controller.getState().approval !== undefined);
    await tick();
    app.stdin.write('n');
    await tick();
    expect(app.lastFrame()).toContain('What should the agent do instead?');
    app.stdin.write('use b.txt');
    await tick();
    app.stdin.write('\r');
    await controller.idle();
    await tick();
    expect(app.frames.join('\n')).toContain('declined this action and said: use b.txt');
    app.unmount();
  });
});
