import {
  isAbortError,
  type ChatEvent,
  type ChatRequest,
  type Message,
  type ModelFacts,
  type ModelInfo,
  type ModelProvider,
  type StopReason,
  type ToolSpec,
} from '@anvil/core';
import {
  connectionError,
  streamError,
  httpStatusError,
  nodeHttpClient,
  type HttpClient,
} from './http.js';
import { finalStopReason, hasToolCall, prepareRequest } from './prepare.js';
import { sseData } from './stream.js';
import { newToolCallId, normalizeToolCall, parseLenientJson } from './text-protocol/index.js';

/**
 * Adapter for the OpenAI chat-completions wire format, which LM Studio,
 * llama.cpp's server, vLLM, LocalAI and most hosted gateways speak. Differences
 * between servers handled here:
 * - reasoning arrives as `reasoning_content` (llama.cpp, vLLM, DeepSeek) or
 *   `reasoning` (OpenRouter), or inline as <think> tags;
 * - tool-call deltas may omit `index` or `id`;
 * - some servers reject `stream_options`, so a 400 that mentions it retries without.
 */

export interface OpenAICompatibleOptions {
  baseUrl: string;
  apiKey?: string;
  headers?: Record<string, string>;
  http?: HttpClient;
}

interface ToolCallDelta {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface StreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      reasoning?: string | null;
      tool_calls?: ToolCallDelta[];
    };
    finish_reason?: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

function toOpenAIMessages(messages: readonly Message[]): Array<Record<string, unknown>> {
  return messages.map((m) => {
    switch (m.role) {
      case 'system':
      case 'user':
        return { role: m.role, content: m.content };
      case 'assistant':
        return m.toolCalls && m.toolCalls.length > 0
          ? {
              role: 'assistant',
              content: m.content.length > 0 ? m.content : null,
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.name, arguments: JSON.stringify(c.arguments) },
              })),
            }
          : { role: 'assistant', content: m.content };
      case 'tool':
        return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    }
  });
}

function toOpenAITools(tools: readonly ToolSpec[]): Array<Record<string, unknown>> {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

function stopReasonFrom(finish: string | null | undefined): StopReason {
  return finish === 'length' ? 'max_tokens' : 'end_turn';
}

export class OpenAICompatibleProvider implements ModelProvider {
  private readonly http: HttpClient;
  private readonly baseUrl: string;
  private streamOptionsSupported = true;

  constructor(
    readonly id: string,
    private readonly options: OpenAICompatibleOptions,
  ) {
    this.http = options.http ?? nodeHttpClient;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
  }

  private headers(): Record<string, string> {
    return {
      ...(this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {}),
      ...this.options.headers,
    };
  }

  async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await this.request('GET', '/models', undefined, signal, 5000);
    if (res.status !== 200) throw await httpStatusError(this.id, res, 'listing models');
    const body = (await res.json()) as { data?: Array<{ id: string }> };
    return (body.data ?? []).map((m) => ({ id: m.id }));
  }

  /**
   * The OpenAI API has no way to ask for the context size, but the common
   * local servers do: llama.cpp's /props reports the n_ctx it was started
   * with, and LM Studio's /api/v0/models reports the loaded context length.
   * Both are probed; neither failing is an error.
   */
  async describeModel(model: string, signal?: AbortSignal): Promise<ModelFacts> {
    const root = this.baseUrl.replace(/\/v1$/, '');
    const probe = async (url: string): Promise<unknown> => {
      try {
        const res = await this.http({
          method: 'GET',
          url,
          headers: this.headers(),
          signal,
          connectTimeoutMs: 3000,
        });
        return res.status === 200 ? await res.json() : undefined;
      } catch {
        return undefined;
      }
    };
    const props = (await probe(`${root}/props`)) as
      { default_generation_settings?: { n_ctx?: number }; n_ctx?: number } | undefined;
    const nCtx = props?.default_generation_settings?.n_ctx ?? props?.n_ctx;
    if (typeof nCtx === 'number' && nCtx > 0) return { contextWindow: nCtx };

    const lmstudio = (await probe(`${root}/api/v0/models/${encodeURIComponent(model)}`)) as
      | { loaded_context_length?: number; max_context_length?: number; capabilities?: string[] }
      | undefined;
    const ctx = lmstudio?.loaded_context_length ?? lmstudio?.max_context_length;
    const facts: ModelFacts = {};
    if (typeof ctx === 'number' && ctx > 0) facts.contextWindow = ctx;
    if (Array.isArray(lmstudio?.capabilities))
      facts.supportsTools = lmstudio.capabilities.includes('tool_use');
    return facts;
  }

  async *chat(request: ChatRequest, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const prepared = prepareRequest(request);
    const body: Record<string, unknown> = {
      model: request.model,
      messages: toOpenAIMessages(prepared.messages),
      stream: true,
      temperature: request.profile.temperature,
      max_tokens: request.profile.maxOutputTokens,
    };
    if (prepared.stop.length > 0) body.stop = prepared.stop.slice(0, 4); // OpenAI caps at 4
    if (prepared.nativeTools) body.tools = toOpenAITools(prepared.nativeTools);

    let sawToolCall = false;
    let serverReason: StopReason = 'end_turn';
    const pending = new Map<number, { id?: string; name: string; args: string }>();
    const emit = function* (events: ChatEvent[]): Generator<ChatEvent> {
      if (hasToolCall(events)) sawToolCall = true;
      yield* events;
    };
    const tools = request.tools ?? [];
    const flushToolCalls = function* (): Generator<ChatEvent> {
      for (const call of [...pending.values()]) {
        const args = call.args.trim().length === 0 ? {} : parseLenientJson(call.args);
        if (args === undefined) {
          yield {
            type: 'tool_call_error',
            raw: call.args,
            error: `Arguments for ${call.name} are not valid JSON.`,
          };
          continue;
        }
        const normalized = normalizeToolCall(call.name, args, tools);
        if (normalized.ok) {
          sawToolCall = true;
          yield {
            type: 'tool_call',
            call: {
              id: call.id ?? newToolCallId(),
              name: normalized.name,
              arguments: normalized.arguments,
            },
          };
        } else {
          yield {
            type: 'tool_call_error',
            raw: `${call.name}(${call.args})`,
            error: normalized.error,
          };
        }
      }
      pending.clear();
    };

    try {
      const res = await this.openStream(body, signal);
      let finished = false;
      for await (const data of sseData(res.body)) {
        if (data.trim() === '[DONE]') {
          finished = true;
          break;
        }
        const chunk = JSON.parse(data) as StreamChunk;
        for (const choice of chunk.choices ?? []) {
          const delta = choice.delta;
          const reasoning = delta?.reasoning_content ?? delta?.reasoning;
          if (reasoning) yield { type: 'reasoning', delta: reasoning };
          if (delta?.content) yield* emit(prepared.processor.push(delta.content));
          for (const tc of delta?.tool_calls ?? []) {
            const index = tc.index ?? (tc.id ? pending.size : Math.max(0, pending.size - 1));
            const entry = pending.get(index) ?? { name: '', args: '' };
            if (tc.id) entry.id = tc.id;
            if (tc.function?.name) entry.name += tc.function.name;
            if (tc.function?.arguments) entry.args += tc.function.arguments;
            pending.set(index, entry);
          }
          if (choice.finish_reason) {
            finished = true;
            serverReason = stopReasonFrom(choice.finish_reason);
          }
        }
        if (chunk.usage) {
          yield {
            type: 'usage',
            usage: {
              inputTokens: chunk.usage.prompt_tokens ?? 0,
              outputTokens: chunk.usage.completion_tokens ?? 0,
            },
          };
        }
      }
      // Neither [DONE] nor a finish_reason: the connection dropped mid-reply.
      if (!finished) throw new Error('the reply ended before the server finished it');
      yield* emit(prepared.processor.end());
      yield* flushToolCalls();
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) {
        yield* emit(prepared.processor.end());
        yield { type: 'done', stopReason: 'aborted' };
        return;
      }
      throw streamError(this.id, this.baseUrl, error);
    }
    yield { type: 'done', stopReason: finalStopReason(sawToolCall, serverReason) };
  }

  private async openStream(body: Record<string, unknown>, signal: AbortSignal | undefined) {
    if (this.streamOptionsSupported) {
      const res = await this.request(
        'POST',
        '/chat/completions',
        { ...body, stream_options: { include_usage: true } },
        signal,
      );
      if (res.status !== 400) return this.checked(res, body);
      const text = await res.text();
      if (!/stream_options/i.test(text)) {
        return this.checked({ ...res, text: () => Promise.resolve(text) }, body);
      }
      this.streamOptionsSupported = false;
    }
    return this.checked(await this.request('POST', '/chat/completions', body, signal), body);
  }

  private async checked(res: Awaited<ReturnType<HttpClient>>, body: Record<string, unknown>) {
    if (res.status !== 200) {
      throw await httpStatusError(this.id, res, `chat with ${String(body.model)}`);
    }
    return res;
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    signal: AbortSignal | undefined,
    connectTimeoutMs?: number,
  ) {
    try {
      return await this.http({
        method,
        url: `${this.baseUrl}${path}`,
        headers: this.headers(),
        body,
        signal,
        connectTimeoutMs,
      });
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) throw error;
      throw connectionError(this.id, this.baseUrl, error);
    }
  }
}
