import {
  AnvilError,
  type AssistantMessage,
  type ChatEvent,
  type ChatRequest,
  type Message,
  type ToolSpec,
} from '@anvil/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AnthropicProvider,
  DEFAULT_PROFILE,
  createProvider,
  renderAnthropicRequest,
  resolveProfile,
} from '../src/index.js';
import { byteChunks, startFakeServer, type Recorded } from './fake-server.js';

const readFile: ToolSpec = {
  name: 'read_file',
  description: 'Read a file.',
  parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  argAliases: { file_path: 'path' },
};

let servers: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  await Promise.all(servers.map((s) => s.close()));
  servers = [];
});

type Block =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'fallback'; from: { model: string }; to: { model: string } };

interface Reply {
  content: Block[];
  stop_reason?: string;
  stop_details?: unknown;
  model?: string;
  usage?: Record<string, number>;
}

/** A Messages API SSE stream for one reply, as the server sends it. */
function sse(reply: Reply): string {
  const events: Array<Record<string, unknown>> = [];
  events.push({
    type: 'message_start',
    message: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: reply.model ?? 'claude-opus-5-5',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: {
        input_tokens: 10,
        output_tokens: 1,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
        ...reply.usage,
      },
    },
  });
  reply.content.forEach((block, index) => {
    switch (block.type) {
      case 'text':
        events.push({
          type: 'content_block_start',
          index,
          content_block: { type: 'text', text: '' },
        });
        for (const part of block.text.match(/.{1,4}/gs) ?? [])
          events.push({
            type: 'content_block_delta',
            index,
            delta: { type: 'text_delta', text: part },
          });
        break;
      case 'thinking':
        events.push({
          type: 'content_block_start',
          index,
          content_block: { type: 'thinking', thinking: '', signature: '' },
        });
        if (block.thinking)
          events.push({
            type: 'content_block_delta',
            index,
            delta: { type: 'thinking_delta', thinking: block.thinking },
          });
        events.push({
          type: 'content_block_delta',
          index,
          delta: { type: 'signature_delta', signature: block.signature },
        });
        break;
      case 'tool_use':
        events.push({
          type: 'content_block_start',
          index,
          content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
        });
        events.push({
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
        });
        break;
      case 'fallback':
        events.push({ type: 'content_block_start', index, content_block: block });
        break;
    }
    events.push({ type: 'content_block_stop', index });
  });
  events.push({
    type: 'message_delta',
    delta: {
      stop_reason: reply.stop_reason ?? 'end_turn',
      stop_sequence: null,
      ...(reply.stop_details ? { stop_details: reply.stop_details } : {}),
    },
    usage: { output_tokens: 7 },
  });
  events.push({ type: 'message_stop' });
  return events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join('');
}

const MESSAGES = 'POST /v1/messages';

async function serve(replies: Array<Reply | { status: number; json: unknown }>) {
  let n = 0;
  const server = await startFakeServer({
    [MESSAGES]: () => {
      const reply = replies[Math.min(n++, replies.length - 1)]!;
      if ('json' in reply) return reply;
      return { chunks: byteChunks(sse(reply), 37), contentType: 'text/event-stream' };
    },
    'GET /v1/models': () => ({
      json: {
        data: [
          {
            type: 'model',
            id: 'claude-opus-5-5',
            display_name: 'Claude Opus 5.5',
            created_at: '2026-01-01T00:00:00Z',
            max_input_tokens: 1_000_000,
          },
        ],
        has_more: false,
        first_id: 'claude-opus-5-5',
        last_id: 'claude-opus-5-5',
      },
    }),
  });
  servers.push(server);
  return server;
}

const profile = resolveProfile('claude-opus-5-5');

function provider(url: string, firstParty = false) {
  return new AnthropicProvider('anthropic', {
    baseUrl: url,
    apiKey: 'test-key',
    maxRetries: 0,
    firstParty,
  });
}

function request(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: 'claude-opus-5-5',
    messages: [
      { role: 'system', content: 'You are Anvil.' },
      { role: 'user', content: 'hi' },
    ],
    tools: [readFile],
    profile,
    ...overrides,
  };
}

async function collect(stream: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

const text = (events: ChatEvent[]) =>
  events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('');
const body = (r: Recorded) => r.body as Record<string, unknown>;

/** The assistant message an agent would store from these events. */
function assistantFrom(events: ChatEvent[]): AssistantMessage {
  const calls = events.flatMap((e) => (e.type === 'tool_call' ? [e.call] : []));
  const replay = events.find((e) => e.type === 'replay');
  return {
    role: 'assistant',
    content: text(events),
    ...(calls.length > 0 ? { toolCalls: calls } : {}),
    ...(replay?.type === 'replay' ? { replay: replay.replay } : {}),
  };
}

describe('AnthropicProvider', () => {
  it('streams text and summarised thinking, and reports cached tokens in usage', async () => {
    const server = await serve([
      {
        content: [
          { type: 'thinking', thinking: 'Greet back.', signature: 'sig-1' },
          { type: 'text', text: 'Hello there, friend.' },
        ],
        usage: { input_tokens: 5, cache_creation_input_tokens: 100, cache_read_input_tokens: 900 },
      },
    ]);
    const events = await collect(provider(server.url).chat(request()));
    expect(text(events)).toBe('Hello there, friend.');
    expect(events.filter((e) => e.type === 'reasoning').map((e) => e.delta)).toEqual([
      'Greet back.',
    ]);
    expect(events.find((e) => e.type === 'usage')).toEqual({
      type: 'usage',
      usage: { inputTokens: 1005, outputTokens: 7, cachedInputTokens: 900 },
    });
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'end_turn' });

    const sent = body(server.requests[0]!);
    expect(sent.system).toBe('You are Anvil.');
    expect(sent.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]);
    expect(sent.max_tokens).toBe(32_000);
    expect(sent.cache_control).toEqual({ type: 'ephemeral' });
    expect(sent.thinking).toEqual({ type: 'adaptive', display: 'summarized' });
    expect(sent.output_config).toEqual({ effort: 'high' });
    expect(sent).not.toHaveProperty('temperature');
    expect(sent.tools).toEqual([
      { name: 'read_file', description: 'Read a file.', input_schema: readFile.parameters },
    ]);
    // A gateway gets no betas.
    expect(server.requests[0]!.headers['anthropic-beta']).toBeUndefined();
    expect(server.requests[0]!.headers.authorization).toBe('Bearer test-key');
  });

  it('sends the first-party betas: drop_block and refusal fallbacks', async () => {
    const server = await serve([{ content: [{ type: 'text', text: 'ok' }] }]);
    await collect(provider(server.url, true).chat(request()));
    const sent = server.requests[0]!;
    expect(String(sent.headers['anthropic-beta'])).toContain(
      'thinking-binding-controls-2026-08-01',
    );
    expect(String(sent.headers['anthropic-beta'])).toContain('server-side-fallback-2026-07-01');
    expect(body(sent).fallbacks).toBe('default');
    expect(body(sent).thinking).toEqual({
      type: 'adaptive',
      display: 'summarized',
      block_binding: { prefix_mismatch_behavior: 'drop_block' },
    });
  });

  it('turns tool_use blocks into tool calls with their ids', async () => {
    const server = await serve([
      {
        content: [
          { type: 'text', text: 'Reading both.' },
          { type: 'tool_use', id: 'toolu_a', name: 'read_file', input: { path: 'a.ts' } },
          { type: 'tool_use', id: 'toolu_b', name: 'read_file', input: { file_path: 'b.ts' } },
        ],
        stop_reason: 'tool_use',
      },
    ]);
    const events = await collect(provider(server.url).chat(request()));
    expect(events.filter((e) => e.type === 'tool_call').map((e) => e.call)).toEqual([
      { id: 'toolu_a', name: 'read_file', arguments: { path: 'a.ts' } },
      { id: 'toolu_b', name: 'read_file', arguments: { path: 'b.ts' } },
    ]);
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'tool_calls' });
  });

  it('sends thinking back with its turn, and tool results in one user message', async () => {
    const server = await serve([
      {
        content: [
          { type: 'thinking', thinking: 'Need both files.', signature: 'sig-1' },
          { type: 'tool_use', id: 'toolu_a', name: 'read_file', input: { path: 'a.ts' } },
          { type: 'tool_use', id: 'toolu_b', name: 'read_file', input: { path: 'b.ts' } },
        ],
        stop_reason: 'tool_use',
      },
      { content: [{ type: 'text', text: 'Done.' }] },
    ]);
    const anthropic = provider(server.url);
    const first = request();
    const events = await collect(anthropic.chat(first));
    const history: Message[] = [
      ...first.messages,
      assistantFrom(events),
      { role: 'tool', toolCallId: 'toolu_a', name: 'read_file', content: 'A' },
      { role: 'tool', toolCallId: 'toolu_b', name: 'read_file', content: '', isError: true },
    ];
    await collect(anthropic.chat(request({ messages: history })));
    expect(body(server.requests[1]!).messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'Need both files.', signature: 'sig-1' },
          { type: 'tool_use', id: 'toolu_a', name: 'read_file', input: { path: 'a.ts' } },
          { type: 'tool_use', id: 'toolu_b', name: 'read_file', input: { path: 'b.ts' } },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_a', content: 'A' },
          { type: 'tool_result', tool_use_id: 'toolu_b', content: '(no output)', is_error: true },
        ],
      },
    ]);
  });

  it('stops replaying thinking from the first edited message on', async () => {
    const server = await serve([
      {
        content: [
          { type: 'thinking', thinking: 'Look first.', signature: 'sig-1' },
          { type: 'tool_use', id: 'toolu_a', name: 'read_file', input: { path: 'a.ts' } },
        ],
        stop_reason: 'tool_use',
      },
      {
        content: [
          { type: 'thinking', thinking: 'Now answer.', signature: 'sig-2' },
          { type: 'text', text: 'It exports add().' },
        ],
      },
    ]);
    const anthropic = provider(server.url);
    const base = request();
    const turn1 = assistantFrom(await collect(anthropic.chat(base)));
    const afterTool: Message[] = [
      ...base.messages,
      turn1,
      { role: 'tool', toolCallId: 'toolu_a', name: 'read_file', content: 'export const add' },
    ];
    const turn2 = assistantFrom(await collect(anthropic.chat(request({ messages: afterTool }))));
    const history: Message[] = [...afterTool, turn2, { role: 'user', content: 'thanks' }];

    // Unchanged history: both turns keep their thinking.
    const intact = renderAnthropicRequest(history, [readFile]);
    expect(intact.hasThinking).toBe(true);
    const thinkingOf = (r: ReturnType<typeof renderAnthropicRequest>) =>
      r.messages.flatMap((m) =>
        Array.isArray(m.content)
          ? m.content.flatMap((b) => (b.type === 'thinking' ? [b.signature] : []))
          : [],
      );
    expect(thinkingOf(intact)).toEqual(['sig-1', 'sig-2']);

    // A stubbed tool result (context fitting) changes the prefix of turn 2 only.
    const stubbed = history.map((m) =>
      m.role === 'tool' ? { ...m, content: '[read_file output removed to save space]' } : m,
    );
    expect(thinkingOf(renderAnthropicRequest(stubbed, [readFile]))).toEqual(['sig-1']);

    // Different tools: every turn's prefix changed.
    expect(thinkingOf(renderAnthropicRequest(history, []))).toEqual([]);

    // An automatic call added to the final answer keeps its thinking and is appended.
    const withVerify: Message[] = [
      ...afterTool,
      { ...turn2, toolCalls: [{ id: 'verify_1_0', name: 'run_tests', arguments: {} }] },
      { role: 'tool', toolCallId: 'verify_1_0', name: 'run_tests', content: 'ok' },
    ];
    const verified = renderAnthropicRequest(withVerify, [readFile]);
    expect(verified.messages[3]!.content).toEqual([
      { type: 'thinking', thinking: 'Now answer.', signature: 'sig-2' },
      { type: 'text', text: 'It exports add().' },
      { type: 'tool_use', id: 'verify_1_0', name: 'run_tests', input: {} },
    ]);

    // Text the agent changed (an interruption note) falls back to canonical form.
    const interrupted: Message[] = [
      ...afterTool,
      { ...turn2, content: `${turn2.content}\n[interrupted by the user]` },
    ];
    expect(thinkingOf(renderAnthropicRequest(interrupted, [readFile]))).toEqual(['sig-1']);
  });

  it('ignores the declined part of a reply after a server-side fallback', async () => {
    const server = await serve([
      {
        content: [
          { type: 'thinking', thinking: '', signature: 'sig-declined' },
          { type: 'text', text: 'Let me ' },
          { type: 'tool_use', id: 'toolu_x', name: 'read_file', input: { path: 'x' } },
          {
            type: 'fallback',
            from: { model: 'claude-opus-5-5' },
            to: { model: 'claude-opus-4-8' },
          },
          { type: 'text', text: 'check.' },
          { type: 'tool_use', id: 'toolu_y', name: 'read_file', input: { path: 'y' } },
        ],
        stop_reason: 'tool_use',
        model: 'claude-opus-4-8',
      },
    ]);
    const events = await collect(provider(server.url).chat(request()));
    expect(events.filter((e) => e.type === 'tool_call').map((e) => e.call.id)).toEqual(['toolu_y']);
    const replay = events.find((e) => e.type === 'replay');
    expect(replay?.type === 'replay' && replay.replay.content).toEqual([
      { type: 'text', text: 'Let me ' },
      { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } },
      { type: 'text', text: 'check.' },
      { type: 'tool_use', id: 'toolu_y', name: 'read_file', input: { path: 'y' } },
    ]);
  });

  it('reports a tool call cut off by max_tokens instead of running it', async () => {
    const server = await serve([
      {
        content: [{ type: 'tool_use', id: 'toolu_a', name: 'read_file', input: { path: 'a' } }],
        stop_reason: 'max_tokens',
      },
    ]);
    const events = await collect(provider(server.url).chat(request()));
    expect(events.some((e) => e.type === 'tool_call')).toBe(false);
    expect(events.find((e) => e.type === 'tool_call_error')).toMatchObject({
      error: expect.stringContaining('cut off') as unknown,
    });
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'max_tokens' });
  });

  it('raises a refusal as an error naming the category', async () => {
    const server = await serve([
      {
        content: [{ type: 'text', text: 'I' }],
        stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'cyber', explanation: null },
      },
    ]);
    await expect(collect(provider(server.url).chat(request()))).rejects.toThrow(
      /declined to continue \(cyber\)/,
    );
  });

  it('explains a rejected key', async () => {
    const server = await serve([
      {
        status: 401,
        json: {
          type: 'error',
          error: { type: 'authentication_error', message: 'invalid x-api-key' },
        },
      },
    ]);
    const error = await collect(provider(server.url).chat(request())).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AnvilError);
    expect((error as AnvilError).hint).toMatch(/ANTHROPIC_API_KEY/);
  });

  it('strips thinking and retries once when a gateway refuses a replayed signature', async () => {
    const server = await serve([
      {
        status: 400,
        json: {
          type: 'error',
          error: {
            type: 'invalid_request_error',
            message: 'messages.1.content.0: Invalid `signature` in `thinking` block.',
          },
        },
      },
      { content: [{ type: 'text', text: 'Recovered.' }] },
    ]);
    const history: Message[] = [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        content: 'Hello.',
        replay: {
          format: 'anthropic',
          model: 'claude-opus-5-5',
          prefix: renderAnthropicRequest([{ role: 'user', content: 'hi' }], [readFile]).prefix,
          content: [
            { type: 'thinking', thinking: '', signature: 'stale' },
            { type: 'text', text: 'Hello.' },
          ],
        },
      },
      { role: 'user', content: 'again' },
    ];
    const events = await collect(provider(server.url).chat(request({ messages: history })));
    expect(text(events)).toBe('Recovered.');
    const retried = body(server.requests[1]!).messages as Array<{ content: unknown }>;
    expect(retried[1]!.content).toEqual([{ type: 'text', text: 'Hello.' }]);
  });

  it('stops promptly when aborted', async () => {
    const server = await serve([{ content: [{ type: 'text', text: 'x'.repeat(4000) }] }]);
    const controller = new AbortController();
    const events: ChatEvent[] = [];
    for await (const event of provider(server.url).chat(request(), controller.signal)) {
      events.push(event);
      if (event.type === 'text') controller.abort();
    }
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'aborted' });
  });

  it('lists models with their context windows', async () => {
    const server = await serve([]);
    const models = await provider(server.url).listModels();
    expect(models).toEqual([
      {
        id: 'claude-opus-5-5',
        details: 'Claude Opus 5.5',
        contextWindow: 1_000_000,
        supportsTools: true,
      },
    ]);
  });

  it('is created from the built-in preset without a key in config', () => {
    const created = createProvider('anthropic', {
      type: 'anthropic',
      base_url: 'https://api.anthropic.com',
    });
    expect(created).toBeInstanceOf(AnthropicProvider);
  });
});

describe('Claude profiles', () => {
  it('drives current models natively with adaptive thinking', () => {
    expect(resolveProfile('claude-opus-5-5')).toMatchObject({
      toolMode: 'native',
      tier: 'large',
      reasoning: 'native',
      effort: 'high',
      contextWindow: 200_000,
    });
    expect(resolveProfile('claude-sonnet-5-5').effort).toBe('medium');
  });

  it('leaves thinking and effort off for models before 4.6', () => {
    for (const model of ['claude-haiku-4-5', 'claude-sonnet-4-20250514', 'claude-3-7-sonnet']) {
      const p = resolveProfile(model);
      expect(p.reasoning, model).toBe('none');
      expect(p.effort, model).toBeUndefined();
    }
    expect(resolveProfile('claude-opus-4-6').reasoning).toBe('native');
  });

  it('honours an effort override from config', () => {
    expect(
      resolveProfile('claude-opus-5-5', { overrides: { 'claude-*': { effort: 'xhigh' } } }).effort,
    ).toBe('xhigh');
  });

  it('does not change the default profile', () => {
    expect(DEFAULT_PROFILE.effort).toBeUndefined();
  });
});
