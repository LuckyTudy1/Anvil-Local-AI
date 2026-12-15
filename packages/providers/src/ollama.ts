import {
  AnvilError,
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
import { ndjson } from './stream.js';
import { newToolCallId, normalizeToolCall } from './text-protocol/index.js';

/**
 * Adapter for Ollama's native API (/api/chat), which unlike its OpenAI shim
 * lets us set num_ctx. Ollama's default context is small and it truncates the
 * prompt silently when it overflows, which looks to the user like the model
 * "forgetting" the task. We always send the profile's context window.
 */

export interface OllamaOptions {
  baseUrl: string;
  headers?: Record<string, string>;
  http?: HttpClient;
}

interface OllamaToolCall {
  function?: { name?: string; arguments?: unknown };
}

interface OllamaChunk {
  message?: { content?: string; thinking?: string; tool_calls?: OllamaToolCall[] };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
  error?: string;
}

function toOllamaMessages(messages: readonly Message[]): Array<Record<string, unknown>> {
  return messages.map((m) => {
    switch (m.role) {
      case 'system':
      case 'user':
        return { role: m.role, content: m.content };
      case 'assistant':
        return m.toolCalls && m.toolCalls.length > 0
          ? {
              role: 'assistant',
              content: m.content,
              tool_calls: m.toolCalls.map((c) => ({
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : { role: 'assistant', content: m.content };
      case 'tool':
        return { role: 'tool', content: m.content, tool_name: m.name };
    }
  });
}

function toOllamaTools(tools: readonly ToolSpec[]): Array<Record<string, unknown>> {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

function stopReasonFrom(doneReason: string | undefined): StopReason {
  return doneReason === 'length' ? 'max_tokens' : 'end_turn';
}

export class OllamaProvider implements ModelProvider {
  private readonly http: HttpClient;
  private readonly baseUrl: string;

  constructor(
    readonly id: string,
    private readonly options: OllamaOptions,
  ) {
    this.http = options.http ?? nodeHttpClient;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
  }

  async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await this.request('GET', '/api/tags', undefined, signal, 5000);
    if (res.status !== 200) throw await httpStatusError(this.id, res, 'listing models');
    const body = (await res.json()) as {
      models?: Array<{
        name: string;
        details?: { parameter_size?: string; quantization_level?: string };
      }>;
    };
    return (body.models ?? []).map((m) => ({
      id: m.name,
      details: [m.details?.parameter_size, m.details?.quantization_level].filter(Boolean).join(' '),
    }));
  }

  /**
   * Ask Ollama what it knows about a model: its maximum context length and
   * whether its template supports tools. Used to fill gaps in the profile.
   */
  async describeModel(model: string, signal?: AbortSignal): Promise<ModelFacts> {
    const res = await this.request('POST', '/api/show', { model }, signal, 5000);
    if (res.status !== 200) throw await httpStatusError(this.id, res, `describing ${model}`);
    const body = (await res.json()) as {
      model_info?: Record<string, unknown>;
      capabilities?: string[];
    };
    const out: ModelFacts = {};
    for (const [key, value] of Object.entries(body.model_info ?? {})) {
      if (key.endsWith('.context_length') && typeof value === 'number') out.contextWindow = value;
    }
    if (body.capabilities) out.supportsTools = body.capabilities.includes('tools');
    return out;
  }

  async *chat(request: ChatRequest, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const prepared = prepareRequest(request);
    const body: Record<string, unknown> = {
      model: request.model,
      messages: toOllamaMessages(prepared.messages),
      stream: true,
      options: {
        temperature: request.profile.temperature,
        num_ctx: request.profile.contextWindow,
        num_predict: request.profile.maxOutputTokens,
        ...(prepared.stop.length > 0 ? { stop: prepared.stop } : {}),
      },
    };
    if (prepared.nativeTools) body.tools = toOllamaTools(prepared.nativeTools);
    if (request.profile.reasoning === 'native') body.think = true;

    let sawToolCall = false;
    let serverReason: StopReason = 'end_turn';
    let finished = false;
    const emit = function* (events: ChatEvent[]): Generator<ChatEvent> {
      if (hasToolCall(events)) sawToolCall = true;
      yield* events;
    };

    try {
      const res = await this.request('POST', '/api/chat', body, signal);
      if (res.status !== 200)
        throw await httpStatusError(this.id, res, `chat with ${request.model}`);
      for await (const raw of ndjson(res.body)) {
        const chunk = raw as OllamaChunk;
        if (chunk.error) throw new AnvilError(`Ollama error: ${chunk.error}`);
        const message = chunk.message;
        if (message?.thinking) yield { type: 'reasoning', delta: message.thinking };
        if (message?.content) yield* emit(prepared.processor.push(message.content));
        for (const call of message?.tool_calls ?? []) {
          const normalized = normalizeToolCall(
            call.function?.name ?? '',
            call.function?.arguments,
            request.tools ?? [],
          );
          if (normalized.ok) {
            sawToolCall = true;
            yield {
              type: 'tool_call',
              call: { id: newToolCallId(), name: normalized.name, arguments: normalized.arguments },
            };
          } else {
            yield { type: 'tool_call_error', raw: JSON.stringify(call), error: normalized.error };
          }
        }
        if (chunk.done) {
          finished = true;
          serverReason = stopReasonFrom(chunk.done_reason);
          yield {
            type: 'usage',
            usage: {
              inputTokens: chunk.prompt_eval_count ?? 0,
              outputTokens: chunk.eval_count ?? 0,
              ...(chunk.eval_duration ? { generationMs: chunk.eval_duration / 1e6 } : {}),
            },
          };
        }
      }
      // A reply without its final `done` object was cut off, not finished.
      if (!finished) throw new Error('the reply ended before the server finished it');
      yield* emit(prepared.processor.end());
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
        headers: this.options.headers,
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
