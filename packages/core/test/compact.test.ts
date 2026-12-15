import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  Agent,
  ConfigSchema,
  defineTool,
  PermissionPolicy,
  planCompaction,
  Sandbox,
  scriptedCall,
  ScriptedProvider,
  scriptedText,
  SUMMARY_PREFIX,
  TokenCounter,
  transcriptForSummary,
  type AgentEvent,
  type Message,
  type ModelProfile,
  type ScriptStep,
} from '../src/index.js';

const big = (n: number) => 'x'.repeat(n);

function conversation(turns: number, resultChars: number): Message[] {
  const out: Message[] = [{ role: 'system', content: 'S' }];
  for (let i = 0; i < turns; i++) {
    out.push({ role: 'user', content: `request ${i}` });
    out.push({
      role: 'assistant',
      content: '',
      toolCalls: [{ id: `c${i}`, name: 'read_file', arguments: { path: `f${i}` } }],
    });
    out.push({ role: 'tool', toolCallId: `c${i}`, name: 'read_file', content: big(resultChars) });
    out.push({ role: 'assistant', content: `answer ${i}` });
  }
  return out;
}

describe('planCompaction', () => {
  const counter = new TokenCounter();

  it('keeps recent messages verbatim and never starts the tail with a tool result', () => {
    const messages = conversation(6, 3500); // ~1000 tokens per result
    const plan = planCompaction(messages, counter, 6000)!;
    expect(plan.cut).toBeGreaterThan(2);
    expect(messages[plan.cut]!.role).not.toBe('tool');
    const tail = messages.slice(plan.cut);
    expect(counter.estimateMessages(tail)).toBeLessThanOrEqual(6000 * 0.35 + 1100);
  });

  it('carries the current request into the summary when the tail has no user message', () => {
    const messages: Message[] = [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'the one task' },
    ];
    for (let i = 0; i < 8; i++) {
      messages.push({
        role: 'assistant',
        content: '',
        toolCalls: [{ id: `c${i}`, name: 'grep', arguments: { pattern: String(i) } }],
      });
      messages.push({ role: 'tool', toolCallId: `c${i}`, name: 'grep', content: big(3500) });
    }
    const plan = planCompaction(messages, counter, 5000)!;
    expect(plan.request?.content).toBe('the one task');
  });

  it('declines when there is too little to summarise', () => {
    expect(planCompaction(conversation(1, 10), counter, 100_000)).toBeUndefined();
  });

  it('renders a bounded transcript', () => {
    const text = transcriptForSummary(conversation(2, 5000), 4000);
    expect(text).toContain('USER:\nrequest 0');
    expect(text).toContain('[called read_file {"path":"f0"}]');
    expect(text).toContain('RESULT of read_file:');
    expect(text.length).toBeLessThan(4200);
  });
});

const profile: ModelProfile = {
  contextWindow: 8192,
  maxOutputTokens: 512,
  temperature: 0.2,
  toolMode: 'text',
  editFormat: 'search_replace',
  tier: 'small',
  reasoning: 'none',
};

const dump = defineTool({
  name: 'dump',
  description: 'Returns a lot of text.',
  input: z.object({ n: z.string() }),
  kind: 'read',
  tier: 'core',
  async prepare(input) {
    // Many lines, so results survive truncation with most of their size.
    return {
      content: Array.from({ length: 200 }, (_, i) => `${input.n}:${i} ${big(30)}`).join('\n'),
    };
  },
});

async function agentWith(script: ScriptStep[], compactPrompt?: string) {
  const root = await mkdtemp(join(tmpdir(), 'anvil-compact-'));
  const config = ConfigSchema.parse({});
  const provider = new ScriptedProvider(script);
  const agent = new Agent({
    provider,
    model: 'scripted',
    profile,
    tools: [dump],
    systemPrompt: 'SYSTEM',
    sandbox: await Sandbox.create(root),
    config,
    policy: new PermissionPolicy(config.permissions),
    approver: () => Promise.resolve({ kind: 'yes' }),
    ...(compactPrompt ? { compactPrompt } : {}),
  });
  return { agent, provider };
}

async function run(agent: Agent, input: string): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const e of agent.run(input, new AbortController().signal)) events.push(e);
  return events;
}

describe('Agent compaction', () => {
  it('summarises older history when hiding tool results is not enough', async () => {
    // Each result is ~2k tokens of an ~7.3k budget. Four recent results are
    // never hidden, so the fifth model call overflows and is preceded by the
    // summary request.
    const { agent, provider } = await agentWith(
      [
        ...[0, 1, 2, 3].map((i) => [scriptedCall('dump', { n: String(i) })]),
        [scriptedText('- Task: the big job\n- Done: dumped 0-6\n- Next: finish')],
        [scriptedText('Finished.')],
      ],
      'COMPACT PROMPT',
    );
    const events = await run(agent, 'the big job, with exact requirement R7');
    const compacted = events.find((e) => e.type === 'compacted');
    expect(compacted).toBeDefined();
    const summaryRequest = provider.requests.find(
      (r) => r.messages[0]!.content === 'COMPACT PROMPT',
    )!;
    expect(summaryRequest.tools ?? []).toHaveLength(0);
    expect(summaryRequest.messages[1]!.content).toContain('USER:\nthe big job');

    // History: system, summary (with the request verbatim), then recent messages.
    expect(agent.messages[0]!.content).toBe('SYSTEM');
    expect(agent.messages[1]!.content.startsWith(SUMMARY_PREFIX)).toBe(true);
    expect(agent.messages[1]!.content).toContain('the big job, with exact requirement R7');
    expect(agent.messages[1]!.content).toContain('- Done: dumped 0-6');
    expect(events.at(-1)).toMatchObject({ type: 'turn_end', reason: 'done' });
  });

  it('keeps the history when the summary fails', async () => {
    const { agent } = await agentWith([[scriptedText('  ')]], 'COMPACT');
    agent.restore(conversation(6, 3500));
    const before = [...agent.messages];
    await expect(agent.compact(new AbortController().signal)).rejects.toThrow(
      /summary came back empty/,
    );
    expect(agent.messages).toEqual(before);
  });

  it('is off without a compaction prompt', async () => {
    const { agent } = await agentWith([]);
    agent.restore(conversation(6, 3500));
    expect(await agent.compact(new AbortController().signal)).toBeUndefined();
  });
});
