import type { ChatEvent, ChatRequest, ToolSpec } from '@anvil/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROFILE,
  detectLocalServers,
  OllamaProvider,
  OpenAICompatibleProvider,
} from '../src/index.js';
import { byteChunks, startFakeServer } from './fake-server.js';

const readFile: ToolSpec = {
  name: 'read_file',
  description: 'Read a file.',
  parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
};

let servers: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  await Promise.all(servers.map((s) => s.close()));
  servers = [];
});

async function serve(routes: Parameters<typeof startFakeServer>[0]) {
  const server = await startFakeServer(routes);
  servers.push(server);
  return server;
}

async function collect(stream: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

const text = (events: ChatEvent[]) =>
  events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('');

function request(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: 'qwen2.5-coder:7b',
    messages: [{ role: 'user', content: 'hi' }],
    profile: { ...DEFAULT_PROFILE, contextWindow: 8192 },
    ...overrides,
  };
}

describe('OllamaProvider', () => {
  const ndjsonLines = (objects: unknown[]) =>
    objects.map((o) => JSON.stringify(o)).join('\n') + '\n';

  it('streams text split mid-line and mid-character, and reports usage', async () => {
    const body = ndjsonLines([
      { message: { role: 'assistant', content: 'Héllo ' } },
      { message: { role: 'assistant', content: 'wörld ✓' } },
      { done: true, done_reason: 'stop', prompt_eval_count: 12, eval_count: 4, eval_duration: 2e9 },
    ]);
    const server = await serve({ 'POST /api/chat': () => ({ chunks: byteChunks(body, 5) }) });
    const events = await collect(
      new OllamaProvider('ollama', { baseUrl: server.url }).chat(request()),
    );
    expect(text(events)).toBe('Héllo wörld ✓');
    expect(events).toContainEqual({
      type: 'usage',
      usage: { inputTokens: 12, outputTokens: 4, generationMs: 2000 },
    });
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'end_turn' });
  });

  it('always sends num_ctx from the profile', async () => {
    const server = await serve({
      'POST /api/chat': () => ({ chunks: [ndjsonLines([{ done: true, done_reason: 'stop' }])] }),
    });
    await collect(new OllamaProvider('ollama', { baseUrl: server.url }).chat(request()));
    const sent = server.requests[0]!.body as { options: Record<string, unknown> };
    expect(sent.options.num_ctx).toBe(8192);
    expect(sent.options.temperature).toBe(DEFAULT_PROFILE.temperature);
  });

  it('in text mode, describes tools in the prompt and parses calls from content', async () => {
    const content = 'Reading.\n<tool_call name="read_file">\n<path>a.ts</path>\n</tool_call>';
    const server = await serve({
      'POST /api/chat': () => ({
        chunks: [
          ndjsonLines([
            ...byteChunks(content, 7).map((c) => ({ message: { content: c.toString('latin1') } })),
            { done: true, done_reason: 'stop' },
          ]),
        ],
      }),
    });
    // Chunks above were split on bytes but content is ASCII, so latin1 is lossless.
    const events = await collect(
      new OllamaProvider('ollama', { baseUrl: server.url }).chat(
        request({ tools: [readFile], profile: { ...DEFAULT_PROFILE, toolMode: 'text' } }),
      ),
    );
    const sent = server.requests[0]!.body as {
      tools?: unknown;
      messages: Array<{ content: string }>;
      options: { stop: string[] };
    };
    expect(sent.tools).toBeUndefined();
    expect(sent.messages[0]!.content).toContain('### read_file');
    expect(sent.options.stop).toContain('<tool_result');
    expect(text(events)).toBe('Reading.\n');
    expect(events.find((e) => e.type === 'tool_call')).toMatchObject({
      call: { name: 'read_file', arguments: { path: 'a.ts' } },
    });
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'tool_calls' });
  });

  it('in native mode, sends tools and normalises native tool calls', async () => {
    const server = await serve({
      'POST /api/chat': () => ({
        chunks: [
          ndjsonLines([
            {
              message: {
                content: '',
                tool_calls: [{ function: { name: 'readFile', arguments: { file_path: 'x' } } }],
              },
            },
            { done: true, done_reason: 'stop' },
          ]),
        ],
      }),
    });
    const tools = [{ ...readFile, argAliases: { file_path: 'path' } }];
    const events = await collect(
      new OllamaProvider('ollama', { baseUrl: server.url }).chat(
        request({ tools, profile: { ...DEFAULT_PROFILE, toolMode: 'native' } }),
      ),
    );
    expect((server.requests[0]!.body as { tools: unknown[] }).tools).toHaveLength(1);
    expect(events.find((e) => e.type === 'tool_call')).toMatchObject({
      call: { name: 'read_file', arguments: { path: 'x' } },
    });
  });

  it('maps a missing model to a helpful error', async () => {
    const server = await serve({
      'POST /api/chat': () => ({ status: 404, json: { error: "model 'nope' not found" } }),
    });
    await expect(
      collect(
        new OllamaProvider('ollama', { baseUrl: server.url }).chat(request({ model: 'nope' })),
      ),
    ).rejects.toMatchObject({
      message: expect.stringContaining('HTTP 404'),
      hint: expect.stringContaining('ollama pull'),
    });
  });

  it('reports a server that is not running', async () => {
    const provider = new OllamaProvider('ollama', { baseUrl: 'http://127.0.0.1:9' });
    await expect(collect(provider.chat(request()))).rejects.toMatchObject({
      message: expect.stringContaining('Cannot reach provider "ollama"'),
    });
  });

  it('reads model context length and tool support from /api/show', async () => {
    const server = await serve({
      'POST /api/show': () => ({
        json: {
          model_info: { 'qwen2.context_length': 32768 },
          capabilities: ['completion', 'tools'],
        },
      }),
    });
    const info = await new OllamaProvider('ollama', { baseUrl: server.url }).describeModel('m');
    expect(info).toEqual({ contextWindow: 32768, supportsTools: true });
  });

  it('stops and reports aborted when the signal fires mid-stream', async () => {
    const lines = Array.from({ length: 50 }, (_, i) => ({ message: { content: `${i} ` } }));
    const server = await serve({
      'POST /api/chat': () => ({ chunks: lines.map((l) => JSON.stringify(l) + '\n') }),
    });
    const controller = new AbortController();
    const events: ChatEvent[] = [];
    for await (const event of new OllamaProvider('ollama', { baseUrl: server.url }).chat(
      request(),
      controller.signal,
    )) {
      events.push(event);
      if (events.length === 3) controller.abort();
    }
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'aborted' });
    expect(events.length).toBeLessThan(50);
  });

  it('treats a stream without the final done object as a lost connection', async () => {
    const server = await serve({
      'POST /api/chat': () => ({
        chunks: [JSON.stringify({ message: { content: 'Hel' } }) + '\n'],
        crash: true,
      }),
    });
    await expect(
      collect(new OllamaProvider('ollama', { baseUrl: server.url }).chat(request())),
    ).rejects.toThrow(/Lost the connection to provider "ollama"/);
  });
});

describe('OpenAICompatibleProvider', () => {
  const sse = (objects: unknown[]) =>
    objects.map((o) => `data: ${JSON.stringify(o)}\n\n`).join('') + 'data: [DONE]\n\n';

  it('streams content, splits reasoning_content and <think> tags, reports usage', async () => {
    const body = sse([
      { choices: [{ delta: { reasoning_content: 'hmm' } }] },
      { choices: [{ delta: { content: '<think>more</think>Hel' } }] },
      { choices: [{ delta: { content: 'lo' }, finish_reason: 'stop' }] },
      { choices: [], usage: { prompt_tokens: 9, completion_tokens: 3 } },
    ]);
    const server = await serve({
      'POST /v1/chat/completions': () => ({ chunks: byteChunks(body, 11) }),
    });
    const events = await collect(
      new OpenAICompatibleProvider('lmstudio', { baseUrl: `${server.url}/v1` }).chat(request()),
    );
    expect(text(events)).toBe('Hello');
    expect(
      events.filter((e) => e.type === 'reasoning').map((e) => (e as { delta: string }).delta),
    ).toEqual(['hmm', 'more']);
    expect(events).toContainEqual({ type: 'usage', usage: { inputTokens: 9, outputTokens: 3 } });
    const sent = server.requests[0]!.body as Record<string, unknown>;
    expect(sent.stream_options).toEqual({ include_usage: true });
    expect(sent.max_tokens).toBe(DEFAULT_PROFILE.maxOutputTokens);
  });

  it('assembles native tool-call deltas across chunks and repairs their JSON', async () => {
    const body = sse([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'c1', function: { name: 'read_file', arguments: '{"pa' } },
              ],
            },
          },
        ],
      },
      {
        choices: [
          { delta: { tool_calls: [{ index: 0, function: { arguments: "th\": 'a.ts',}" } }] } },
        ],
      },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    ]);
    const server = await serve({ 'POST /chat/completions': () => ({ chunks: [body] }) });
    const events = await collect(
      new OpenAICompatibleProvider('x', { baseUrl: server.url }).chat(
        request({ tools: [readFile], profile: { ...DEFAULT_PROFILE, toolMode: 'native' } }),
      ),
    );
    expect(events.find((e) => e.type === 'tool_call')).toEqual({
      type: 'tool_call',
      call: { id: 'c1', name: 'read_file', arguments: { path: 'a.ts' } },
    });
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'tool_calls' });
  });

  it('renders canonical history with tool_calls and tool messages', async () => {
    const server = await serve({ 'POST /chat/completions': () => ({ chunks: [sse([])] }) });
    await collect(
      new OpenAICompatibleProvider('x', { baseUrl: server.url, apiKey: 'k' }).chat(
        request({
          tools: [readFile],
          profile: { ...DEFAULT_PROFILE, toolMode: 'native' },
          messages: [
            { role: 'user', content: 'read a' },
            {
              role: 'assistant',
              content: '',
              toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a' } }],
            },
            { role: 'tool', toolCallId: 'c1', name: 'read_file', content: 'A' },
          ],
        }),
      ),
    );
    const req = server.requests[0]!;
    expect(req.headers.authorization).toBe('Bearer k');
    expect((req.body as { messages: unknown[] }).messages).toEqual([
      { role: 'user', content: 'read a' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'c1',
            type: 'function',
            function: { name: 'read_file', arguments: '{"path":"a"}' },
          },
        ],
      },
      { role: 'tool', tool_call_id: 'c1', content: 'A' },
    ]);
  });

  it('retries without stream_options when the server rejects them', async () => {
    let calls = 0;
    const server = await serve({
      'POST /chat/completions': (req) => {
        calls++;
        return (req.body as Record<string, unknown>).stream_options
          ? {
              status: 400,
              json: { error: { message: 'Unrecognized request argument: stream_options' } },
            }
          : { chunks: [sse([{ choices: [{ delta: { content: 'ok' } }] }])] };
      },
    });
    const provider = new OpenAICompatibleProvider('x', { baseUrl: server.url });
    expect(text(await collect(provider.chat(request())))).toBe('ok');
    expect(text(await collect(provider.chat(request())))).toBe('ok');
    expect(calls).toBe(3); // the second chat remembers and skips the failing attempt
  });

  it('surfaces the server error message on other failures', async () => {
    const server = await serve({
      'POST /chat/completions': () => ({
        status: 500,
        json: { error: { message: 'out of memory' } },
      }),
    });
    await expect(
      collect(new OpenAICompatibleProvider('x', { baseUrl: server.url }).chat(request())),
    ).rejects.toThrow(/HTTP 500.*out of memory/);
  });

  it('explains a connection lost in the middle of a reply', async () => {
    const server = await serve({
      'POST /chat/completions': () => ({
        contentType: 'text/event-stream',
        chunks: [`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hel' } }] })}\n\n`],
        crash: true,
      }),
    });
    const provider = new OpenAICompatibleProvider('llamacpp', { baseUrl: server.url });
    await expect(collect(provider.chat(request()))).rejects.toThrow(
      /Lost the connection to provider "llamacpp" .* while the model was replying/,
    );
  });
});

describe('detectLocalServers', () => {
  it('finds running local servers and never probes remote ones', async () => {
    const server = await serve({
      'GET /api/tags': () => ({
        json: {
          models: [
            {
              name: 'qwen2.5-coder:7b',
              details: { parameter_size: '7.6B', quantization_level: 'Q4_K_M' },
            },
          ],
        },
      }),
      'GET /v1/models': () => ({ json: { data: [{ id: 'local-model' }] } }),
    });
    const found = await detectLocalServers({
      ollama: { type: 'ollama', base_url: server.url },
      lmstudio: { type: 'openai-compatible', base_url: `${server.url}/v1` },
      dead: { type: 'ollama', base_url: 'http://127.0.0.1:9' },
      remote: { type: 'openai-compatible', base_url: 'https://api.example.com/v1' },
    });
    expect(found.map((f) => f.providerId).sort()).toEqual(['lmstudio', 'ollama']);
    expect(found.find((f) => f.providerId === 'ollama')!.models[0]).toEqual({
      id: 'qwen2.5-coder:7b',
      details: '7.6B Q4_K_M',
    });
    expect(server.requests.every((r) => r.url !== '/remote')).toBe(true);
  });
});
