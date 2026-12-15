import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ConfigSchema,
  scriptedCall,
  ScriptedProvider,
  scriptedText,
  type ModelProfile,
  type ScriptStep,
} from '@anvil/core';
import { SessionStore } from '@anvil/core';
import { SessionRecorder } from '../src/history.js';
import { createAgentSession } from '../src/session.js';
import { UiController, type Entry, type UiState } from '../src/ui/controller.js';

const profile: ModelProfile = {
  contextWindow: 16_384,
  maxOutputTokens: 1024,
  temperature: 0.2,
  toolMode: 'text',
  editFormat: 'search_replace',
  tier: 'small',
  reasoning: 'none',
};

async function setup(
  script: ScriptStep[],
  checkpoints = true,
  config: Record<string, unknown> = {},
) {
  const root = await mkdtemp(join(tmpdir(), 'anvil-ui-'));
  const home = await mkdtemp(join(tmpdir(), 'anvil-home-'));
  const provider = new ScriptedProvider(script);
  const ref: { c?: UiController } = {};
  const session = await createAgentSession({
    choice: { providerId: 'scripted', provider, model: 'scripted', profile },
    config: ConfigSchema.parse({ ...config, checkpoints: { enabled: checkpoints } }),
    cwd: root,
    home,
    approver: (r) => ref.c!.approver(r),
    askUser: (q) => ref.c!.askUser(q),
  });
  const controller = new UiController(session);
  ref.c = controller;
  return { controller, provider, root: session.sandbox.root, session };
}

function waitFor(controller: UiController, predicate: (s: UiState) => boolean): Promise<UiState> {
  return new Promise((resolve) => {
    if (predicate(controller.getState())) return resolve(controller.getState());
    const unsubscribe = controller.subscribe(() => {
      if (predicate(controller.getState())) {
        unsubscribe();
        resolve(controller.getState());
      }
    });
  });
}

const kinds = (entries: Entry[]) => entries.map((e) => e.kind);
const notices = (s: UiState) => s.done.flatMap((e) => (e.kind === 'notice' ? [e.text] : []));

describe('UiController', () => {
  it('runs a turn and moves finished entries to the static list', async () => {
    const { controller } = await setup([[scriptedText('Hello **there**.')]]);
    expect(controller.submit('hi')).toBe(true);
    await controller.idle();
    const state = controller.getState();
    expect(state.running).toBe(false);
    expect(state.live).toEqual([]);
    expect(kinds(state.done)).toEqual(['user', 'assistant']);
    expect(state.done[1]).toMatchObject({ text: 'Hello **there**.', final: true });
    expect(state.contextTokens).toBeGreaterThan(0);
  });

  it('keeps tool entries in call order even when calls arrive before results', async () => {
    const { controller, root } = await setup([
      [
        scriptedCall('list_dir', { path: '.' }, 'a'),
        scriptedCall('glob', { pattern: '*.md' }, 'b'),
      ],
      [scriptedText('Two files.')],
    ]);
    await writeFile(join(root, 'README.md'), '# hi\n');
    controller.submit('look around');
    await controller.idle();
    const tools = controller.getState().done.filter((e) => e.kind === 'tool');
    expect(tools.map((e) => e.kind === 'tool' && [e.call.id, e.status])).toEqual([
      ['a', 'ok'],
      ['b', 'ok'],
    ]);
  });

  it('asks for approval, applies the edit, and /undo restores the files', async () => {
    const { controller, provider, root } = await setup([
      [scriptedCall('write_file', { path: 'hello.txt', content: 'hi\n' })],
      [scriptedText('Created hello.txt.')],
      [scriptedText('ok')],
    ]);
    controller.submit('create hello.txt');
    const asking = await waitFor(controller, (s) => s.approval !== undefined);
    expect(asking.approval!.preview.title).toMatch(/hello\.txt/);
    expect(asking.approval!.preview.diffs?.[0]?.isNew).toBe(true);
    controller.answerApproval({ kind: 'yes' });
    await controller.idle();
    expect(await readFile(join(root, 'hello.txt'), 'utf8')).toBe('hi\n');
    const tool = controller.getState().done.find((e) => e.kind === 'tool');
    expect(tool).toMatchObject({ status: 'ok', result: { diffs: [{ path: 'hello.txt' }] } });

    controller.submit('/undo');
    await waitFor(controller, (s) => notices(s).some((n) => n.startsWith('Restored')));
    await expect(readFile(join(root, 'hello.txt'), 'utf8')).rejects.toThrow();

    // The model is told about the undo with the next message.
    controller.submit('next');
    await controller.idle();
    expect(provider.requests[2]!.messages.at(-1)!.content).toMatch(
      /^\[Note: The user undid the file changes from their request "create hello.txt" \(restored: hello\.txt\)/,
    );
  });

  it('sends a "no" with feedback back to the model', async () => {
    const { controller, provider } = await setup([
      [scriptedCall('write_file', { path: 'x.txt', content: 'x' })],
      [scriptedText('Understood.')],
    ]);
    controller.submit('make x');
    await waitFor(controller, (s) => s.approval !== undefined);
    controller.answerApproval({ kind: 'no', feedback: 'call it y.txt' });
    await controller.idle();
    expect(provider.requests[1]!.messages.at(-1)!.content).toBe(
      'The user declined this action and said: call it y.txt',
    );
  });

  it('treats input during a turn as guidance and Esc as an interrupt', async () => {
    const { controller, session } = await setup([
      [scriptedCall('write_file', { path: 'x.txt', content: 'x' })],
      [scriptedText('never')],
    ]);
    controller.submit('make x');
    await waitFor(controller, (s) => s.approval !== undefined);
    controller.submit('use tabs');
    expect(controller.getState().live.some((e) => e.kind === 'user' && e.guidance)).toBe(true);
    controller.interrupt();
    await controller.idle();
    const state = controller.getState();
    expect(state.running).toBe(false);
    expect(state.approval).toBeUndefined();
    expect(notices(state)).toContain('Interrupted.');
    expect(session.agent.turnCheckpoints).toHaveLength(0);
  });

  it('routes the input box to ask_user questions', async () => {
    const { controller, provider } = await setup([
      [scriptedCall('ask_user', { question: 'Which port?' })],
      [scriptedText('Using 3000.')],
    ]);
    controller.submit('start it');
    await waitFor(controller, (s) => s.question !== undefined);
    expect(controller.getState().question).toBe('Which port?');
    controller.submit('3000');
    await controller.idle();
    expect(provider.requests[1]!.messages.at(-1)!.content).toContain('3000');
  });

  it('handles slash commands', async () => {
    const { controller } = await setup([], false);
    controller.submit('/help');
    expect(controller.getState().done.at(-1)).toMatchObject({ kind: 'help' });
    expect(controller.submit('/nope')).toBe(false);
    expect(notices(controller.getState()).at(-1)).toMatch(/Unknown command \/nope/);
    controller.submit('/context');
    expect(notices(controller.getState()).at(-1)).toMatch(
      /^Context: [\d.]+k? of 16k tokens \(\d+%\) \(estimated\)\. System prompt [\d.]+k?, tools [\d.]+k?, conversation 0 in 0 messages/,
    );
    controller.submit('/undo');
    await waitFor(controller, (s) => notices(s).some((n) => /Checkpoints are disabled/.test(n)));
    controller.submit('/verbose');
    expect(controller.getState().verbose).toBe(true);
    controller.submit('/exit');
    expect(controller.getState().exiting).toBe(true);
  });

  it('puts a repo map in the system prompt and rebuilds it on /map and /clear', async () => {
    const { controller, root, session } = await setup([], false);
    expect(session.repoMap).toBeUndefined(); // empty project
    await writeFile(join(root, 'shop.ts'), 'export function checkout(total: number) {}\n');
    controller.submit('/map');
    await controller.idle();
    const help = controller.getState().done.at(-1);
    expect(help).toMatchObject({ kind: 'help' });
    expect(help?.kind === 'help' && help.lines.join('\n')).toContain(
      'export function checkout(total: number)',
    );
    expect(session.agent.messages[0]!.content).toContain('# Repository map');
    expect(session.agent.toolNames).toContain('find_symbol');

    await writeFile(join(root, 'tax.ts'), 'export function vatFor(total: number) {}\n');
    controller.submit('/clear');
    await controller.idle();
    expect(session.agent.messages[0]!.content).toContain('vatFor');
    controller.submit('/context');
    expect(notices(controller.getState()).at(-1)).toMatch(
      /System prompt [\d.]+k? \(repo map \d+\)/,
    );
  });

  it('plans without changing files, then /act carries out the plan', async () => {
    const { controller, provider, root, session } = await setup(
      [
        [scriptedCall('write_file', { path: 'early.txt', content: 'too soon' })],
        [scriptedText('1. Create hello.txt with "hi".')],
        [scriptedCall('write_file', { path: 'hello.txt', content: 'hi' })],
        [scriptedText('Created hello.txt.')],
      ],
      false,
    );
    controller.submit('/plan add a hello file');
    await controller.idle();
    expect(session.agent.mode).toBe('plan');
    expect(controller.getState().mode).toBe('plan');
    expect(provider.requests[0]!.messages.at(-1)!.content).toMatch(
      /^\[Plan mode: .*\]\n\nadd a hello file$/s,
    );
    // The write was blocked, not approved.
    expect(provider.requests[1]!.messages.at(-1)!.content).toMatch(/Not allowed: plan mode/);
    expect(notices(controller.getState()).at(-1)).toMatch(/^Plan ready\. \/act carries it out/);

    controller.submit('/act');
    await waitFor(controller, (s) => s.approval !== undefined);
    controller.answerApproval({ kind: 'yes' });
    await controller.idle();
    expect(session.agent.mode).toBe('act');
    expect(provider.requests[2]!.messages.at(-1)!.content).toBe(
      'The user approved your plan. Carry it out now, step by step.',
    );
    expect(await readFile(join(root, 'hello.txt'), 'utf8')).toBe('hi\n');
    await expect(readFile(join(root, 'early.txt'), 'utf8')).rejects.toThrow();
  });

  it('/init writes ANVIL.md and loads it into the system prompt', async () => {
    const { controller, provider, session } = await setup([
      [scriptedCall('write_file', { path: 'ANVIL.md', content: '# Notes\n- Test: npm test\n' })],
      [scriptedText('Wrote ANVIL.md.')],
    ]);
    expect(session.agent.messages[0]!.content).not.toContain('Test: npm test');
    controller.submit('/init');
    await waitFor(controller, (s) => s.approval !== undefined);
    controller.answerApproval({ kind: 'yes' });
    await controller.idle();
    expect(provider.requests[0]!.messages[1]!.content).toContain('Create a file named ANVIL.md');
    expect(controller.getState().done[0]).toMatchObject({ kind: 'user', text: '/init' });
    expect(session.agent.messages[0]!.content).toContain('# Project instructions');
    expect(session.agent.messages[0]!.content).toContain('- Test: npm test');
    expect(notices(controller.getState()).at(-1)).toMatch(/^Loaded ANVIL\.md/);
  });

  it('saves each turn and resumes it into a new session with a replayed transcript', async () => {
    const db = await SessionStore.open(':memory:');
    const first = await setup([
      [scriptedCall('list_dir', { path: '.' }, 'l1')],
      [scriptedText('The project is empty.')],
    ]);
    const recorder = new SessionRecorder(db, first.root, 'scripted');
    const controller = new UiController(first.session, {
      onTurnEnd: () => recorder.save(first.session.agent),
    });
    controller.submit('what is here?');
    await controller.idle();
    const saved = db.load(recorder.id)!;
    expect(saved.title).toBe('what is here?');
    expect(saved.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);

    const second = await setup([[scriptedText('Still empty.')]]);
    SessionRecorder.resume(second.session.agent, saved);
    const resumed = new UiController(second.session);
    resumed.replay(saved.messages);
    expect(resumed.getState().done.map((e) => e.kind)).toEqual(['user', 'tool', 'assistant']);
    resumed.submit('and now?');
    await resumed.idle();
    // The model sees the earlier conversation.
    const sent = second.provider.requests[0]!.messages;
    expect(sent.map((m) => m.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
    ]);
    db.close();
  });

  describe('multi-agent', () => {
    it('delegates a sub-task to a specialist that shares the project and approvals', async () => {
      const { controller, provider, root, session } = await setup(
        [
          [scriptedCall('delegate', { agent: 'server', task: 'Create hello.txt containing hi.' })],
          [scriptedCall('write_file', { path: 'hello.txt', content: 'hi\n' })],
          [scriptedText('Created hello.txt.')],
          [scriptedText('The backend specialist created hello.txt.')],
        ],
        true,
        { agent: { multi_agent: 'on' }, permissions: { tools: { write_file: 'allow' } } },
      );
      expect(session.multiAgent).toBe(true);
      expect(session.agent.toolNames).toContain('delegate');
      expect(session.agent.toolNames).not.toContain('edit_file');
      controller.submit('add a hello file');
      await controller.idle();
      expect(await readFile(join(root, 'hello.txt'), 'utf8')).toBe('hi\n');
      const delegated = controller
        .getState()
        .done.find((e) => e.kind === 'tool' && e.call.name === 'delegate');
      expect(delegated).toMatchObject({
        status: 'ok',
        output: '✓ write_file hello.txt\n',
        result: { diffs: [{ path: 'hello.txt' }] },
      });
      // The specialist got its own prompt and only the task, not the conversation.
      const sub = provider.requests[1]!.messages;
      expect(sub[0]!.content).toContain('Your speciality: back end');
      expect(sub.slice(1)).toEqual([{ role: 'user', content: 'Create hello.txt containing hi.' }]);
      // The lead read the specialist's report.
      const lead = provider.requests[3]!.messages;
      expect(lead.at(-1)!.content).toMatch(
        /^The backend specialist finished after 1 tool calls\.\nFiles changed: hello\.txt \(new\)\./,
      );
    });

    it('reviews a finished change when agent.reviewer is "always"', async () => {
      const { controller, provider } = await setup(
        [
          [scriptedCall('write_file', { path: 'a.txt', content: 'one\n' })],
          [scriptedText('Wrote a.txt.')],
          [
            scriptedText(
              '- a.txt:1: says one, the user asked for two. Fix: write two.\nVERDICT: CHANGES',
            ),
          ],
          [scriptedText('The reviewer is wrong: the user asked for one.')],
        ],
        true,
        { agent: { reviewer: 'always' }, permissions: { tools: { write_file: 'allow' } } },
      );
      controller.submit('write one to a.txt');
      await controller.idle();
      const review = provider.requests[2]!.messages;
      expect(review[0]!.content).toMatch(/^You are a code reviewer/);
      expect(review[1]!.content).toContain('<request>\nwrite one to a.txt\n</request>');
      expect(review[1]!.content).toMatch(/\+\+\+ b\/a\.txt[\s\S]*\+one/);
      const back = provider.requests[3]!.messages;
      expect(back.at(-2)).toMatchObject({
        role: 'tool',
        name: 'review_changes',
        isError: true,
        content:
          'The reviewer found problems:\n- a.txt:1: says one, the user asked for two. Fix: write two.',
      });
      expect(controller.getState().running).toBe(false);
    });
  });
});
