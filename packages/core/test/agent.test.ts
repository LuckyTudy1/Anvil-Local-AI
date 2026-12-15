import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  Agent,
  CheckpointStore,
  ConfigSchema,
  defineTool,
  PermissionPolicy,
  Sandbox,
  scriptedCall,
  ScriptedProvider,
  scriptedText,
  ordinal,
  unappliedChangeNudge,
  type AgentEvent,
  type AnyTool,
  type ApprovalAnswer,
  type ApprovalRequest,
  type ModelProfile,
  type ReviewHook,
  type ReviewOutcome,
  type ReviewRequest,
  type ScriptStep,
} from '../src/index.js';

const profile: ModelProfile = {
  contextWindow: 16_384,
  maxOutputTokens: 1024,
  temperature: 0.2,
  toolMode: 'text',
  editFormat: 'search_replace',
  tier: 'small',
  reasoning: 'none',
};

const echoTool = defineTool({
  name: 'echo',
  description: 'Echo text back.',
  input: z.object({ text: z.string() }),
  kind: 'read',
  tier: 'core',
  example: { text: 'hello' },
  async prepare(input) {
    return {
      preview: { title: 'echo' },
      writes: false,
      run: async () => ({ content: `echo: ${input.text}` }),
    };
  },
});

const fail = defineTool({
  name: 'fail',
  description: 'Always fails.',
  input: z.object({}),
  kind: 'read',
  tier: 'core',
  async prepare() {
    return { content: 'Error: the thing is broken', isError: true };
  },
});

/** Writes a file in the project; streams two output chunks. */
const touch = defineTool({
  name: 'touch',
  description: 'Write a file.',
  input: z.object({ path: z.string(), content: z.string() }),
  kind: 'write',
  tier: 'core',
  async prepare(input, ctx) {
    const abs = await ctx.sandbox.resolve(input.path, 'write');
    return {
      preview: { title: `Write ${input.path}` },
      writes: true,
      async run() {
        ctx.onOutput?.('writing...');
        await writeFile(abs, input.content);
        ctx.onOutput?.('done');
        return {
          content: `wrote ${input.path}`,
          diffs: [
            { path: input.path, diff: `+${input.content}`, added: 1, removed: 0, isNew: true },
          ],
        };
      },
    };
  },
});

interface Harness {
  agent: Agent;
  provider: ScriptedProvider;
  approvals: ApprovalRequest[];
  root: string;
}

async function harness(
  script: ScriptStep[],
  options: {
    answers?: ApprovalAnswer[];
    config?: Record<string, unknown>;
    checkpoints?: boolean;
    profile?: Partial<ModelProfile>;
    tools?: AnyTool[];
    review?: ReviewHook;
  } = {},
): Promise<Harness> {
  const root = await mkdtemp(join(tmpdir(), 'anvil-agent-'));
  const sandbox = await Sandbox.create(root);
  const config = ConfigSchema.parse(options.config ?? {});
  const provider = new ScriptedProvider(script);
  const approvals: ApprovalRequest[] = [];
  const answers = [...(options.answers ?? [])];
  const agent = new Agent({
    provider,
    model: 'scripted',
    profile: { ...profile, ...options.profile },
    tools: [echoTool, fail, touch, ...(options.tools ?? [])],
    systemPrompt: 'You are a test agent.',
    sandbox,
    config,
    policy: new PermissionPolicy(config.permissions),
    approver: async (request) => {
      approvals.push(request);
      return answers.shift() ?? { kind: 'yes' };
    },
    ...(options.review ? { review: options.review } : {}),
    ...(options.checkpoints
      ? {
          checkpoints: new CheckpointStore(
            sandbox.root,
            join(root, '..', `${basename(root)}-shadow`),
          ),
        }
      : {}),
  });
  return { agent, provider, approvals, root: sandbox.root };
}

async function runTurn(
  agent: Agent,
  input: string,
  signal = new AbortController().signal,
): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const event of agent.run(input, signal)) events.push(event);
  return events;
}

const end = (events: AgentEvent[]) => events.at(-1);
const results = (events: AgentEvent[]) =>
  events.flatMap((e) =>
    e.type === 'tool_result'
      ? [{ name: e.call.name, status: e.status, content: e.result.content }]
      : [],
  );

describe('Agent loop', () => {
  it('ends the turn when the model answers without tools', async () => {
    const { agent } = await harness([[scriptedText('Hello!')]]);
    const events = await runTurn(agent, 'hi');
    expect(end(events)).toEqual({ type: 'turn_end', reason: 'done' });
    expect(agent.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant']);
  });

  it('runs tools and sends results back to the model', async () => {
    const { agent, provider } = await harness([
      [scriptedText('Let me check.'), scriptedCall('echo', { text: 'ping' }, 'c1')],
      [scriptedText('It said ping.')],
    ]);
    const events = await runTurn(agent, 'echo ping');
    expect(results(events)).toEqual([{ name: 'echo', status: 'ok', content: 'echo: ping' }]);
    const second = provider.requests[1]!.messages;
    expect(second.at(-2)).toMatchObject({
      role: 'assistant',
      toolCalls: [{ id: 'c1', name: 'echo' }],
    });
    expect(second.at(-1)).toEqual({
      role: 'tool',
      toolCallId: 'c1',
      name: 'echo',
      content: 'echo: ping',
    });
    expect(end(events)).toMatchObject({ reason: 'done' });
  });

  it('explains invalid arguments with an example', async () => {
    const { agent } = await harness(
      [[scriptedCall('echo', { txt: 'x' })], [scriptedText('ok')]],
      {},
    );
    const events = await runTurn(agent, 'go');
    const [result] = results(events);
    expect(result!.status).toBe('error');
    expect(result!.content).toMatch(/Invalid arguments for echo: text: /);
    expect(result!.content).toContain('"arguments":{"text":"hello"}');
  });

  it('asks before writes, checkpoints once per turn, and streams tool output', async () => {
    const { agent, approvals, root } = await harness(
      [
        [
          scriptedCall('touch', { path: 'a.txt', content: 'A' }),
          scriptedCall('touch', { path: 'b.txt', content: 'B' }),
        ],
        [scriptedText('Done.')],
      ],
      { checkpoints: true },
    );
    await writeFile(join(root, 'a.txt'), 'original');
    const events = await runTurn(agent, 'write files');
    expect(approvals.map((a) => a.preview.title)).toEqual(['Write a.txt', 'Write b.txt']);
    expect(events.filter((e) => e.type === 'checkpoint')).toHaveLength(1);
    expect(
      events.filter((e) => e.type === 'tool_output').map((e) => (e as { chunk: string }).chunk),
    ).toEqual(['writing...', 'done', 'writing...', 'done']);
    expect(agent.turnCheckpoints).toHaveLength(1);

    // The checkpoint restores the state from before the turn.
    const store = new CheckpointStore(root, join(root, '..', `${basename(root)}-shadow`));
    await store.restore(agent.turnCheckpoints[0]!.checkpoint.id);
    expect(await readFile(join(root, 'a.txt'), 'utf8')).toBe('original');
    await expect(readFile(join(root, 'b.txt'), 'utf8')).rejects.toThrow();
  });

  it('"always" stops asking for that tool for the rest of the session', async () => {
    const { agent, approvals } = await harness(
      [
        [scriptedCall('touch', { path: 'a', content: '' })],
        [scriptedCall('touch', { path: 'b', content: '' })],
        [scriptedText('ok')],
      ],
      { answers: [{ kind: 'always' }] },
    );
    await runTurn(agent, 'go');
    expect(approvals).toHaveLength(1);
  });

  it('a plain "no" ends the turn and skips the remaining calls', async () => {
    const { agent, provider } = await harness(
      [[scriptedCall('touch', { path: 'a', content: '' }), scriptedCall('echo', { text: 'x' })]],
      { answers: [{ kind: 'no' }] },
    );
    const events = await runTurn(agent, 'go');
    expect(results(events).map((r) => r.status)).toEqual(['denied', 'skipped']);
    expect(end(events)).toMatchObject({ reason: 'denied' });
    expect(provider.remaining).toBe(0);
  });

  it('"no" with feedback continues and tells the model why', async () => {
    const { agent, provider } = await harness(
      [[scriptedCall('touch', { path: 'a', content: '' })], [scriptedText('ok, b instead')]],
      { answers: [{ kind: 'no', feedback: 'use b' }] },
    );
    const events = await runTurn(agent, 'go');
    expect(end(events)).toMatchObject({ reason: 'done' });
    expect(provider.requests[1]!.messages.at(-1)!.content).toBe(
      'The user declined this action and said: use b',
    );
  });

  it('respects a deny rule from config without asking', async () => {
    const { agent, approvals } = await harness(
      [[scriptedCall('touch', { path: 'a', content: '' })], [scriptedText('ok')]],
      { config: { permissions: { tools: { touch: 'deny' } } } },
    );
    const events = await runTurn(agent, 'go');
    expect(approvals).toHaveLength(0);
    expect(results(events)[0]).toMatchObject({
      status: 'denied',
      content: expect.stringMatching(/disabled in your config/),
    });
  });

  it('warns on the third identical call and stops on the fifth', async () => {
    const same = () => [scriptedCall('echo', { text: 'again' })];
    const { agent } = await harness([
      same(),
      same(),
      same(),
      same(),
      same(),
      [scriptedText('never')],
    ]);
    const events = await runTurn(agent, 'loop');
    const contents = results(events).map((r) => r.content);
    expect(contents[1]).not.toMatch(/Do not repeat/);
    expect(contents[2]).toMatch(/3 times and nothing has changed/);
    expect(end(events)).toMatchObject({ reason: 'stuck' });
  });

  it('stops when the same error keeps coming back', async () => {
    const { agent } = await harness(
      Array.from({ length: 6 }, () => [scriptedCall('fail', {}, `f${Math.random()}`)]),
    );
    const events = await runTurn(agent, 'go');
    expect(end(events)).toMatchObject({ reason: 'stuck' });
  });

  it('stops at max_steps', async () => {
    const { agent } = await harness(
      Array.from({ length: 3 }, (_, i) => [scriptedCall('echo', { text: String(i) })]),
      { config: { agent: { max_steps: 3 } } },
    );
    const events = await runTurn(agent, 'go');
    expect(end(events)).toMatchObject({ reason: 'max_steps' });
  });

  it('nudges a model that announces an action without calling a tool', async () => {
    const { agent, provider } = await harness([
      [scriptedText("I'll now update the file.")],
      [scriptedCall('echo', { text: 'x' })],
      [scriptedText('All done, I changed the greeting.')],
    ]);
    const events = await runTurn(agent, 'go');
    expect(provider.requests[1]!.messages.at(-1)!.content).toMatch(/did not call a tool/);
    expect(end(events)).toMatchObject({ reason: 'done' });
  });

  it('feeds unparseable tool calls back as a correction', async () => {
    const { agent, provider } = await harness([
      [{ type: 'tool_call_error', raw: '<tool_call>', error: 'The tool call has no tool name.' }],
      [scriptedText('fixed')],
    ]);
    await runTurn(agent, 'go');
    expect(provider.requests[1]!.messages.at(-1)!.content).toMatch(
      /could not be used: The tool call has no tool name/,
    );
  });

  it('stops promptly on abort and keeps the partial reply', async () => {
    const controller = new AbortController();
    const { agent } = await harness([[scriptedText('partial '), scriptedText('more')]]);
    const events: AgentEvent[] = [];
    for await (const event of agent.run('go', controller.signal)) {
      events.push(event);
      if (event.type === 'text') controller.abort();
    }
    expect(end(events)).toMatchObject({ reason: 'aborted' });
    expect(agent.messages.at(-1)!.content).toMatch(/^partial .*\[interrupted by the user\]/s);
  });

  it('injects guidance typed while the agent works', async () => {
    const { agent, provider } = await harness([
      [scriptedCall('echo', { text: 'x' })],
      [scriptedText('ok')],
    ]);
    const events: AgentEvent[] = [];
    for await (const event of agent.run('go', new AbortController().signal)) {
      events.push(event);
      if (event.type === 'tool_result') agent.inject('use TypeScript');
    }
    expect(provider.requests[1]!.messages.at(-1)!.content).toBe(
      'Guidance from the user while you work: use TypeScript',
    );
  });

  it('hides old tool results when the context fills up', async () => {
    const big = 'x'.repeat(9000);
    const steps: ScriptStep[] = Array.from({ length: 6 }, (_, i) => [
      scriptedCall('echo', { text: `${i}${big}` }),
    ]);
    steps.push([scriptedText('done')]);
    const { agent, provider } = await harness(steps, {
      profile: { contextWindow: 8192, maxOutputTokens: 512 },
    });
    const events = await runTurn(agent, 'go');
    expect(
      events.some((e) => e.type === 'notice' && /hid \d+ old tool result/.test(e.message)),
    ).toBe(true);
    const last = provider.requests.at(-1)!.messages;
    expect(
      last.some((m) => m.role === 'tool' && m.content.startsWith('[echo output removed')),
    ).toBe(true);
    expect(agent.messages.every((m) => !m.content.startsWith('[echo output removed'))).toBe(true); // history untouched
  });

  it('ends a text-mode reply at prose that follows a tool call', async () => {
    const { agent, provider } = await harness([
      [
        scriptedText('Reading both.\n'),
        scriptedCall('echo', { text: 'a' }, 'c1'),
        scriptedText('\n\n'),
        scriptedCall('echo', { text: 'b' }, 'c2'),
        scriptedText('\nThe file says hello, so now I will'),
        scriptedCall('echo', { text: 'never' }, 'c3'),
      ],
      [scriptedText('Both read.')],
    ]);
    const events = await runTurn(agent, 'read');
    expect(results(events).map((r) => r.content)).toEqual(['echo: a', 'echo: b']);
    const reply = provider.requests[1]!.messages[2]!;
    expect(reply.content).toBe('Reading both.\n\n\n');
    expect(reply.role === 'assistant' && reply.toolCalls?.map((c) => c.id)).toEqual(['c1', 'c2']);
  });

  it('keeps prose after tool calls when the model uses native tool calling', async () => {
    const { agent } = await harness(
      [[scriptedCall('echo', { text: 'a' }), scriptedText(' and more')], [scriptedText('ok')]],
      { profile: { toolMode: 'native' } },
    );
    const events = await runTurn(agent, 'go');
    expect(
      events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta),
    ).toContain(' and more');
  });

  it('asks the model to apply code it only wrote in its reply', async () => {
    const { agent, provider } = await harness([
      [
        scriptedText(
          'Here is the function:\n```js\nexport function mode(v) {\n  return v[0];\n}\n```',
        ),
      ],
      [scriptedCall('touch', { path: 'mode.js', content: 'export function mode() {}' })],
      [scriptedText('Added mode() in mode.js.')],
    ]);
    const events = await runTurn(agent, 'Add a mode function');
    expect(provider.requests[1]!.messages.at(-1)!.content).toMatch(
      /^You wrote code in your reply, but no file was changed/,
    );
    expect(
      events.some((e) => e.type === 'notice' && /No file was changed yet/.test(e.message)),
    ).toBe(true);
    expect(end(events)).toMatchObject({ reason: 'done' });
    expect(provider.requests).toHaveLength(3);
  });
});

/** A run_tests stand-in that passes or fails in the given order. */
function fakeTests(outcomes: boolean[]) {
  const runs: boolean[] = [];
  const tool = defineTool({
    name: 'run_tests',
    description: 'Run the tests.',
    input: z.object({}),
    kind: 'read',
    tier: 'core',
    async prepare() {
      return {
        preview: { title: 'Run tests' },
        writes: false,
        run: async () => {
          const ok = outcomes.shift() ?? true;
          runs.push(ok);
          return ok
            ? { content: 'Tests passed' }
            : { content: 'Tests FAILED: expected 2, got 3', isError: true };
        },
      };
    },
  });
  return { tool, runs };
}

describe('automatic verification', () => {
  it('runs the tests when a turn changed files and sends failures back', async () => {
    const tests = fakeTests([false, true]);
    const { agent, provider } = await harness(
      [
        [scriptedCall('touch', { path: 'a.txt', content: '3' })],
        [scriptedText('Done.')],
        [scriptedCall('touch', { path: 'a.txt', content: '2' })],
        [scriptedText('Fixed.')],
      ],
      { tools: [tests.tool] },
    );
    const events = await runTurn(agent, 'make it 2');
    expect(tests.runs).toEqual([false, true]);
    expect(results(events).map((r) => `${r.name}:${r.status}`)).toEqual([
      'touch:ok',
      'run_tests:error',
      'touch:ok',
      'run_tests:ok',
    ]);
    expect(end(events)).toMatchObject({ reason: 'done' });
    // The automatic call hangs off the model's final answer, then the failure goes back.
    const sent = provider.requests[2]!.messages;
    expect(sent.at(-3)).toMatchObject({
      role: 'assistant',
      content: 'Done.',
      toolCalls: [{ name: 'run_tests' }],
    });
    expect(sent.at(-2)).toMatchObject({ role: 'tool', name: 'run_tests', isError: true });
    expect(sent.at(-1)!.content).toMatch(/^The tests fail after your change/);
  });

  it('does not run them again when the model already did, or when nothing changed', async () => {
    const tests = fakeTests([true]);
    const { agent } = await harness(
      [
        [scriptedCall('touch', { path: 'a.txt', content: '2' })],
        [scriptedCall('run_tests', {})],
        [scriptedText('Done, tests pass.')],
        [scriptedText('Nothing to change.')],
      ],
      { tools: [tests.tool] },
    );
    await runTurn(agent, 'make it 2');
    await runTurn(agent, 'explain it');
    expect(tests.runs).toEqual([true]);
  });

  it('stops going back after verify.max_rounds and says the tests still fail', async () => {
    const tests = fakeTests([false, false]);
    const { agent } = await harness(
      [
        [scriptedCall('touch', { path: 'a.txt', content: '3' })],
        [scriptedText('Done.')],
        [scriptedCall('touch', { path: 'a.txt', content: '4' })],
        [scriptedText('Done again.')],
      ],
      { tools: [tests.tool], config: { verify: { max_rounds: 1 } } },
    );
    const events = await runTurn(agent, 'make it 2');
    expect(tests.runs).toEqual([false, false]);
    expect(events.filter((e) => e.type === 'notice').at(-1)).toMatchObject({
      level: 'warn',
      message: 'The tests still fail after 2 automatic check(s).',
    });
    expect(end(events)).toMatchObject({ reason: 'done' });
  });

  it('is off when disabled in the config', async () => {
    const tests = fakeTests([]);
    const { agent } = await harness(
      [[scriptedCall('touch', { path: 'a.txt', content: '2' })], [scriptedText('Done.')]],
      { tools: [tests.tool], config: { verify: { enabled: false } } },
    );
    await runTurn(agent, 'make it 2');
    expect(tests.runs).toEqual([]);
  });
});

/** An update_todos stand-in: every line is an item, "[x]" marks it done. */
const todoTool = defineTool({
  name: 'update_todos',
  description: 'Keep a checklist.',
  input: z.object({ todos: z.string() }),
  kind: 'meta',
  tier: 'core',
  async prepare(input, ctx) {
    return {
      preview: { title: 'Update the task list' },
      writes: false,
      run: async () => {
        ctx.session.todos = input.todos.split('\n').map((line) => ({
          text: line.slice(4),
          status: line.startsWith('[x]') ? ('done' as const) : ('todo' as const),
        }));
        return { content: 'Task list updated' };
      },
    };
  },
});

describe('task list reminder', () => {
  it('sends the model back once when it stops with open items', async () => {
    const { agent, provider } = await harness(
      [
        [scriptedCall('update_todos', { todos: '[x] read\n[ ] write' })],
        [scriptedText('Done.')],
        [scriptedCall('update_todos', { todos: '[x] read\n[x] write' })],
        [scriptedText('All done.')],
      ],
      { tools: [todoTool] },
    );
    const events = await runTurn(agent, 'go');
    expect(events.some((e) => e.type === 'notice' && /unfinished items/.test(e.message))).toBe(
      true,
    );
    expect(provider.requests[2]!.messages.at(-1)!.content).toMatch(
      /still has 1 unfinished item\(s\):\n- write\n/,
    );
    expect(provider.requests).toHaveLength(4);
    expect(end(events)).toMatchObject({ reason: 'done' });
    expect(agent.todos.every((item) => item.status === 'done')).toBe(true);
  });

  it('reminds only once, and not for a list from an earlier turn', async () => {
    const { agent, provider } = await harness(
      [
        [scriptedCall('update_todos', { todos: '[ ] write' })],
        [scriptedText('Done.')],
        [scriptedText('Really done.')],
        [scriptedText('Hello.')],
      ],
      { tools: [todoTool] },
    );
    await runTurn(agent, 'go');
    expect(provider.requests).toHaveLength(3);
    const events = await runTurn(agent, 'hi');
    expect(provider.requests).toHaveLength(4);
    expect(end(events)).toMatchObject({ reason: 'done' });
    agent.clear();
    expect(agent.todos).toEqual([]);
  });
});

/** A review hook that answers from a list and records what it was asked. */
function fakeReviewer(outcomes: ReviewOutcome[]) {
  const requests: ReviewRequest[] = [];
  const hook: ReviewHook = async (request, { onOutput }) => {
    requests.push({ ...request, diffs: [...request.diffs] });
    onOutput?.('reading the diff\n');
    return outcomes.shift() ?? { approved: true, report: 'Looks right.' };
  };
  return { hook, requests };
}

describe('review', () => {
  it('reviews a change to several files and sends problems back once', async () => {
    const reviewer = fakeReviewer([
      { approved: false, report: '- b.txt:1: should say 2. Fix: write 2.' },
    ]);
    const { agent, provider } = await harness(
      [
        [scriptedCall('touch', { path: 'a.txt', content: '1' })],
        [scriptedCall('touch', { path: 'b.txt', content: '1' })],
        [scriptedText('Done.')],
        [scriptedCall('touch', { path: 'b.txt', content: '2' })],
        [scriptedText('Fixed b.txt.')],
      ],
      { review: reviewer.hook },
    );
    const events = await runTurn(agent, 'write a and b');
    expect(reviewer.requests).toHaveLength(1);
    expect(reviewer.requests[0]!.request).toBe('write a and b');
    expect(reviewer.requests[0]!.diffs.map((d) => d.path)).toEqual(['a.txt', 'b.txt']);
    expect(results(events).map((r) => `${r.name}:${r.status}`)).toEqual([
      'touch:ok',
      'touch:ok',
      'review_changes:error',
      'touch:ok',
    ]);
    expect(events.some((e) => e.type === 'tool_output' && e.chunk === 'reading the diff\n')).toBe(
      true,
    );
    const sent = provider.requests[3]!.messages;
    expect(sent.at(-3)).toMatchObject({
      role: 'assistant',
      toolCalls: [{ name: 'review_changes' }],
    });
    expect(sent.at(-1)!.content).toMatch(/^A reviewer checked your change and found problems/);
    expect(end(events)).toMatchObject({ reason: 'done' });
    // The model is never offered the review tool.
    expect(agent.toolNames).not.toContain('review_changes');
  });

  it('runs after passing tests, on the same final answer', async () => {
    const tests = fakeTests([true]);
    const reviewer = fakeReviewer([]);
    const { agent } = await harness(
      [[scriptedCall('touch', { path: 'a.txt', content: '1' })], [scriptedText('Done.')]],
      { tools: [tests.tool], review: reviewer.hook, config: { agent: { reviewer: 'always' } } },
    );
    const events = await runTurn(agent, 'write a');
    expect(results(events).map((r) => r.name)).toEqual(['touch', 'run_tests', 'review_changes']);
    const final = agent.messages.findLast((m) => m.role === 'assistant');
    expect(final).toMatchObject({
      content: 'Done.',
      toolCalls: [{ name: 'run_tests' }, { name: 'review_changes' }],
    });
    expect(end(events)).toMatchObject({ reason: 'done' });
  });

  it('skips small single-file changes on auto, and everything on never', async () => {
    const reviewer = fakeReviewer([]);
    const small = await harness(
      [[scriptedCall('touch', { path: 'a.txt', content: '1' })], [scriptedText('Done.')]],
      { review: reviewer.hook },
    );
    await runTurn(small.agent, 'write a');
    const never = await harness(
      [
        [scriptedCall('touch', { path: 'a.txt', content: '1' })],
        [scriptedCall('touch', { path: 'b.txt', content: '1' })],
        [scriptedText('Done.')],
      ],
      { review: reviewer.hook, config: { agent: { reviewer: 'never' } } },
    );
    await runTurn(never.agent, 'write a and b');
    expect(reviewer.requests).toHaveLength(0);
  });

  it('does not review while the tests still fail', async () => {
    const tests = fakeTests([false]);
    const reviewer = fakeReviewer([]);
    const { agent } = await harness(
      [[scriptedCall('touch', { path: 'a.txt', content: '1' })], [scriptedText('Done.')]],
      {
        tools: [tests.tool],
        review: reviewer.hook,
        config: { agent: { reviewer: 'always' }, verify: { max_rounds: 0 } },
      },
    );
    await runTurn(agent, 'write a');
    expect(reviewer.requests).toHaveLength(0);
  });
});

describe('ordinal', () => {
  it('writes English ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '101st',
      '111th',
    ]);
  });
});

describe('unappliedChangeNudge', () => {
  const code = 'Use this:\n```js\nconst a = 1;\nconst b = 2;\n```';
  it('flags claimed changes when nothing changed', () => {
    expect(unappliedChangeNudge('look at the tests', 'I have updated the tests.', 0)).toMatch(
      /says files were changed/,
    );
    expect(unappliedChangeNudge('go', '- Added the `mode` function', 0)).toMatch(
      /says files were changed/,
    );
  });
  it('flags code in the reply for change requests only', () => {
    expect(unappliedChangeNudge('Add a helper', code, 0)).toMatch(/wrote code in your reply/);
    expect(unappliedChangeNudge('How do I add a helper?', code, 0)).toBeUndefined();
    expect(unappliedChangeNudge('what does this do', code, 0)).toBeUndefined();
  });
  it('trusts the answer once files changed', () => {
    expect(unappliedChangeNudge('Add a helper', `I have added it.\n${code}`, 1)).toBeUndefined();
  });
});
