import { createHash, type Hash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessage,
  BetaMessageParam,
  BetaMessageStreamParams,
  BetaStopReason,
  BetaThinkingConfigParam,
  BetaTool,
  BetaToolResultBlockParam,
  BetaToolUnion,
  BetaToolUseBlockParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import {
  AnvilError,
  isAbortError,
  type AssistantMessage,
  type ChatEvent,
  type ChatRequest,
  type Message,
  type ModelFacts,
  type ModelInfo,
  type ModelProvider,
  type ProviderReplay,
  type StopReason,
  type ToolSpec,
} from '@anvil/core';
import { finalStopReason, hasToolCall, prepareRequest } from './prepare.js';
import { normalizeToolCall } from './text-protocol/index.js';

/**
 * Adapter for Anthropic's Messages API, through the official SDK (D-026).
 *
 * What differs from the OpenAI-style adapters:
 * - Thinking blocks are signed and must go back unchanged with the turn that
 *   produced them. Each signature is bound to the conversation before it, so
 *   a turn is replayed in its wire form only while everything before it is
 *   exactly what was sent when it was produced (`replay.prefix`). Anvil edits
 *   history (keep-tail compaction, stubbed tool results, automatic test and
 *   review calls on a final answer); from the first edit on, turns go back in
 *   canonical form, without thinking. On the first-party API, `drop_block`
 *   covers any edit this check misses.
 * - Tool results for one turn go back in a single user message.
 * - Prompt caching: top-level `cache_control` caches the whole prefix of
 *   every request, which the next request in an agent loop extends.
 * - `input_tokens` excludes cached tokens; usage reports the sum.
 * - No sampling parameters: current models reject them.
 */

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
export const ANTHROPIC_REPLAY_FORMAT = 'anthropic';

const THINKING_BINDING_BETA = 'thinking-binding-controls-2026-08-01';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** Models that take server-side refusal fallbacks (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
]);
const AUTH_HINT =
  'Set ANTHROPIC_API_KEY (or the variable named by api_key_env), or sign in with `ant auth login`.';

export interface AnthropicOptions {
  baseUrl?: string;
  apiKey?: string;
  headers?: Record<string, string>;
  /** Retries for 429, 5xx and dropped connections before a reply starts; the SDK backs off. */
  maxRetries?: number;
  /**
   * Send the first-party betas (thinking drop_block, refusal fallbacks).
   * Default: when base_url is api.anthropic.com. Gateways may reject them.
   */
  firstParty?: boolean;
}

/** Tool call ids must match ^[a-zA-Z0-9_-]+$ on this API. */
function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '_') || 'call';
}

function squash(text: string): string {
  return text.replace(/\s+/g, '');
}

function isThinking(block: BetaContentBlockParam): boolean {
  return block.type === 'thinking' || block.type === 'redacted_thinking';
}

function toolUse(call: { id: string; name: string; arguments: unknown }): BetaToolUseBlockParam {
  return { type: 'tool_use', id: safeId(call.id), name: call.name, input: call.arguments };
}

function toAnthropicTools(tools: readonly ToolSpec[]): BetaTool[] {
  return [...tools]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: { type: 'object', ...t.parameters },
    }));
}

/**
 * The turn to store for replay: the response's blocks in request form. After
 * a mid-reply server-side fallback, thinking and tool calls before the last
 * fallback block belong to the declined attempt and are not sent back; the
 * fallback block itself stays where it was.
 */
export function replayBlocks(content: readonly BetaContentBlock[]): BetaContentBlockParam[] {
  const boundary = content.findLastIndex((b) => b.type === 'fallback');
  const out: BetaContentBlockParam[] = [];
  content.forEach((block, i) => {
    const declined = i < boundary;
    switch (block.type) {
      case 'text':
        if (block.text.length > 0) out.push({ type: 'text', text: block.text });
        break;
      case 'thinking':
        if (!declined)
          out.push({ type: 'thinking', thinking: block.thinking, signature: block.signature });
        break;
      case 'redacted_thinking':
        if (!declined) out.push({ type: 'redacted_thinking', data: block.data });
        break;
      case 'tool_use':
        if (!declined)
          out.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input });
        break;
      case 'fallback':
        out.push({ type: 'fallback', from: block.from, to: block.to });
        break;
      default:
        // Server tools (web search, code execution) are never requested.
        break;
    }
  });
  return out;
}

interface Rendered {
  system: string;
  messages: BetaMessageParam[];
  tools: BetaToolUnion[] | undefined;
  /** Fingerprint of system, tools and all messages: the prefix of the reply. */
  prefix: string;
  /** Whether any thinking block is being sent back. */
  hasThinking: boolean;
}

/**
 * Render canonical messages to the Messages API. Leading system messages
 * become the system prompt; a later one becomes user text. Consecutive tool
 * results and user text merge into one user message.
 */
export function renderRequest(
  messages: readonly Message[],
  tools: readonly ToolSpec[] | undefined,
  options: { stripThinking?: boolean } = {},
): Rendered {
  let i = 0;
  const system: string[] = [];
  while (i < messages.length && messages[i]!.role === 'system') system.push(messages[i++]!.content);
  const wireTools = tools && tools.length > 0 ? toAnthropicTools(tools) : undefined;

  const hash: Hash = createHash('sha256');
  hash.update(JSON.stringify({ system: system.join('\n\n'), tools: wireTools ?? [] }));
  const out: BetaMessageParam[] = [];
  let pending: BetaContentBlockParam[] = [];
  let hasThinking = false;
  const flushUser = (): void => {
    if (pending.length === 0) return;
    const message: BetaMessageParam = { role: 'user', content: pending };
    out.push(message);
    hash.update(JSON.stringify(message));
    pending = [];
  };

  for (; i < messages.length; i++) {
    const m = messages[i]!;
    switch (m.role) {
      case 'system':
        pending.push({ type: 'text', text: `<system>\n${m.content}\n</system>` });
        break;
      case 'user':
        if (m.content.length > 0) pending.push({ type: 'text', text: m.content });
        break;
      case 'tool': {
        const result: BetaToolResultBlockParam = {
          type: 'tool_result',
          tool_use_id: safeId(m.toolCallId),
          content: m.content.length > 0 ? m.content : '(no output)',
          ...(m.isError ? { is_error: true } : {}),
        };
        // Results go before any text in the same user message.
        const firstText = pending.findIndex((b) => b.type !== 'tool_result');
        if (firstText === -1) pending.push(result);
        else pending.splice(firstText, 0, result);
        break;
      }
      case 'assistant': {
        flushUser();
        const prefix = hash.copy().digest('base64url');
        let content = replayed(m, prefix) ?? canonical(m);
        if (options.stripThinking) content = content.filter((b) => !isThinking(b));
        if (content.length === 0) break;
        if (content.some(isThinking)) hasThinking = true;
        const message: BetaMessageParam = { role: 'assistant', content };
        out.push(message);
        hash.update(JSON.stringify(message));
        break;
      }
    }
  }
  flushUser();
  return {
    system: system.join('\n\n'),
    messages: out,
    tools: wireTools,
    prefix: hash.digest('base64url'),
    hasThinking,
  };
}

function canonical(m: AssistantMessage): BetaContentBlockParam[] {
  const blocks: BetaContentBlockParam[] = [];
  if (m.content.trim().length > 0) blocks.push({ type: 'text', text: m.content });
  for (const call of m.toolCalls ?? []) blocks.push(toolUse(call));
  return blocks;
}

/**
 * The stored wire form of a turn, if it may be sent back: written by this
 * adapter for this exact prefix, saying the same text, with the same tool
 * calls. Calls Anvil added afterwards (automatic tests, review) are appended.
 */
function replayed(m: AssistantMessage, prefix: string): BetaContentBlockParam[] | undefined {
  const replay = m.replay;
  if (replay?.format !== ANTHROPIC_REPLAY_FORMAT || replay.prefix !== prefix) return undefined;
  if (!Array.isArray(replay.content)) return undefined;
  const blocks = replay.content as BetaContentBlockParam[];
  const ids = blocks.flatMap((b) => (b.type === 'tool_use' ? [b.id] : []));
  const calls = m.toolCalls ?? [];
  if (ids.length > calls.length || ids.some((id, i) => id !== safeId(calls[i]!.id))) {
    return undefined;
  }
  const text = blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  if (squash(text) !== squash(m.content)) return undefined;
  return [...blocks, ...calls.slice(ids.length).map(toolUse)];
}

function stopReasonFrom(reason: BetaStopReason | null): StopReason {
  switch (reason) {
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'max_tokens';
    case 'stop_sequence':
      return 'stop_sequence';
    default:
      return 'end_turn';
  }
}

function apiMessage(error: { error?: unknown; message: string }): string {
  const body = error.error as { error?: { message?: unknown } } | undefined;
  return typeof body?.error?.message === 'string' ? body.error.message : error.message;
}

/** A thinking block the API will not accept back in this conversation. */
function isThinkingBindingError(error: unknown): boolean {
  const cause = error instanceof AnvilError ? error.cause : error;
  return (
    cause instanceof Anthropic.BadRequestError &&
    /signature/i.test(apiMessage(cause)) &&
    /thinking/i.test(apiMessage(cause))
  );
}

export class AnthropicProvider implements ModelProvider {
  private client: Anthropic | undefined;
  private readonly baseUrl: string;
  /** First-party API: send the betas for thinking drops and refusal fallbacks. */
  private readonly official: boolean;
  /** Set after the API refused replayed thinking without drop_block (a gateway). */
  private stripThinking = false;

  constructor(
    readonly id: string,
    private readonly options: AnthropicOptions = {},
  ) {
    this.baseUrl = (options.baseUrl ?? ANTHROPIC_BASE_URL).replace(/\/+$/, '');
    this.official =
      options.firstParty ?? new URL(this.baseUrl).hostname === new URL(ANTHROPIC_BASE_URL).hostname;
  }

  /** Created on first use, so a missing key fails a request, not startup. */
  private sdk(): Anthropic {
    if (!this.client) {
      try {
        this.client = new Anthropic({
          baseURL: this.baseUrl,
          ...(this.options.apiKey !== undefined ? { apiKey: this.options.apiKey } : {}),
          ...(this.options.headers ? { defaultHeaders: this.options.headers } : {}),
          maxRetries: this.options.maxRetries ?? 4,
        });
      } catch (error) {
        throw this.wrap(error, 'connect');
      }
    }
    return this.client;
  }

  async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    try {
      const models: ModelInfo[] = [];
      for await (const model of this.sdk().models.list({}, { signal })) {
        models.push({
          id: model.id,
          details: model.display_name,
          ...(model.max_input_tokens ? { contextWindow: model.max_input_tokens } : {}),
          supportsTools: true,
        });
      }
      return models;
    } catch (error) {
      throw this.wrap(error, 'listing models');
    }
  }

  async describeModel(model: string, signal?: AbortSignal): Promise<ModelFacts> {
    const info = await this.sdk().models.retrieve(model, {}, { signal });
    return {
      ...(info.max_input_tokens ? { contextWindow: info.max_input_tokens } : {}),
      supportsTools: true,
    };
  }

  async *chat(request: ChatRequest, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    let started = false;
    try {
      for await (const event of this.attempt(request, signal, this.stripThinking)) {
        started = true;
        yield event;
      }
    } catch (error) {
      if (started || !isThinkingBindingError(error)) throw error;
      // Without drop_block (a gateway rejected the beta, or none was sent),
      // stop replaying thinking for the rest of the session and retry once.
      this.stripThinking = true;
      yield* this.attempt(request, signal, true);
    }
  }

  private async *attempt(
    request: ChatRequest,
    signal: AbortSignal | undefined,
    stripThinking: boolean,
  ): AsyncGenerator<ChatEvent> {
    const prepared = prepareRequest(request);
    const rendered = renderRequest(prepared.messages, prepared.nativeTools, { stripThinking });
    const params = this.params(request, rendered, prepared.stop);

    let sawToolCall = false;
    let textBlocks = 0;
    const emit = function* (events: ChatEvent[]): Generator<ChatEvent> {
      if (hasToolCall(events)) sawToolCall = true;
      yield* events;
    };

    let final: BetaMessage;
    try {
      const stream = this.sdk().beta.messages.stream(params, { signal });
      for await (const event of stream) {
        if (event.type === 'content_block_start' && event.content_block.type === 'text') {
          // Separate text blocks the way a reader would expect.
          if (textBlocks++ > 0) yield* emit(prepared.processor.push('\n\n'));
        } else if (event.type === 'content_block_delta') {
          if (event.delta.type === 'text_delta') {
            yield* emit(prepared.processor.push(event.delta.text));
          } else if (event.delta.type === 'thinking_delta' && event.delta.thinking.length > 0) {
            yield { type: 'reasoning', delta: event.delta.thinking };
          }
        }
      }
      final = await stream.finalMessage();
    } catch (error) {
      if (signal?.aborted || isAbortError(error) || error instanceof Anthropic.APIUserAbortError) {
        yield* emit(prepared.processor.end());
        yield { type: 'done', stopReason: 'aborted' };
        return;
      }
      throw this.wrap(error, `chat with ${request.model}`);
    }

    if (final.stop_reason === 'refusal') {
      const category = final.stop_details?.category;
      throw new AnvilError(
        `${request.model} declined to continue${category ? ` (${category})` : ''}.`,
        { hint: 'Rephrase the request, or switch model with /model.' },
      );
    }

    yield* emit(prepared.processor.end());

    // Native tool calls: those after the last fallback block, in order.
    const boundary = final.content.findLastIndex((b) => b.type === 'fallback');
    const tools = request.tools ?? [];
    for (let index = boundary + 1; index < final.content.length; index++) {
      const block = final.content[index]!;
      if (block.type !== 'tool_use') continue;
      const cutOff = final.stop_reason === 'max_tokens' && index === final.content.length - 1;
      if (cutOff) {
        yield {
          type: 'tool_call_error',
          raw: `${block.name}(${JSON.stringify(block.input)})`,
          error: `The call to ${block.name} was cut off by the reply length limit. Make smaller changes per call.`,
        };
        continue;
      }
      const normalized = normalizeToolCall(block.name, block.input ?? {}, tools);
      if (normalized.ok) {
        sawToolCall = true;
        yield {
          type: 'tool_call',
          call: { id: block.id, name: normalized.name, arguments: normalized.arguments },
        };
      } else {
        yield {
          type: 'tool_call_error',
          raw: `${block.name}(${JSON.stringify(block.input)})`,
          error: normalized.error,
        };
      }
    }

    const usage = final.usage;
    const cached = usage.cache_read_input_tokens ?? 0;
    yield {
      type: 'usage',
      usage: {
        inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + cached,
        outputTokens: usage.output_tokens,
        ...(cached > 0 ? { cachedInputTokens: cached } : {}),
      },
    };
    const replay: ProviderReplay = {
      format: ANTHROPIC_REPLAY_FORMAT,
      model: final.model,
      prefix: rendered.prefix,
      content: replayBlocks(final.content),
    };
    yield { type: 'replay', replay };
    yield {
      type: 'done',
      stopReason: finalStopReason(sawToolCall, stopReasonFrom(final.stop_reason)),
    };
  }

  private params(
    request: ChatRequest,
    rendered: Rendered,
    stop: string[],
  ): BetaMessageStreamParams {
    const { profile, model } = request;
    const betas: string[] = [];
    let thinking: BetaThinkingConfigParam | undefined;
    if (profile.reasoning === 'native') {
      thinking = {
        type: 'adaptive',
        // The 4.6 models already summarise; later ones default to omitting.
        ...(/-4-6(?:$|[^0-9])/.test(model) ? {} : { display: 'summarized' as const }),
        ...(this.official
          ? { block_binding: { prefix_mismatch_behavior: 'drop_block' as const } }
          : {}),
      };
      if (this.official) betas.push(THINKING_BINDING_BETA);
    }
    const fallbacks = this.official && FALLBACK_MODELS.has(model);
    if (fallbacks) betas.push(FALLBACK_BETA);
    return {
      model,
      max_tokens: profile.maxOutputTokens,
      messages: rendered.messages,
      ...(rendered.system.length > 0 ? { system: rendered.system } : {}),
      ...(rendered.tools ? { tools: rendered.tools } : {}),
      ...(stop.length > 0 ? { stop_sequences: stop } : {}),
      ...(thinking ? { thinking } : {}),
      ...(profile.effort ? { output_config: { effort: profile.effort } } : {}),
      ...(fallbacks ? { fallbacks: 'default' as const } : {}),
      ...(betas.length > 0 ? { betas } : {}),
      cache_control: { type: 'ephemeral' },
    };
  }

  /** An AnvilError with a hint for the common failures; anything else unchanged. */
  private wrap(error: unknown, doing: string): Error {
    const where = new URL(this.baseUrl).host;
    if (error instanceof AnvilError) return error;
    if (error instanceof Anthropic.APIConnectionError) {
      return new AnvilError(`Could not reach ${where} (${this.id}) while ${doing}.`, {
        hint: 'Check your network connection, or base_url in the provider config.',
        cause: error,
      });
    }
    if (error instanceof Anthropic.AuthenticationError) {
      return new AnvilError(`${where} rejected the credentials (${this.id}).`, {
        hint: AUTH_HINT,
        cause: error,
      });
    }
    if (error instanceof Anthropic.PermissionDeniedError) {
      return new AnvilError(`${where} refused ${doing}: ${apiMessage(error)}`, { cause: error });
    }
    if (error instanceof Anthropic.NotFoundError) {
      return new AnvilError(`${where} does not know that model (${doing}): ${apiMessage(error)}`, {
        hint: 'Check the model name, e.g. claude-opus-5-5.',
        cause: error,
      });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return new AnvilError(`${where} is rate limiting this key (${doing}).`, {
        hint: 'Wait a minute and try again. Anvil already retried with backoff.',
        cause: error,
      });
    }
    if (error instanceof Anthropic.APIError) {
      return new AnvilError(
        `${where} returned ${error.status ?? 'an error'} (${doing}): ${apiMessage(error)}`,
        { cause: error },
      );
    }
    if (error instanceof Anthropic.AnthropicError && /auth|api.?key/i.test(error.message)) {
      return new AnvilError(`No credentials for ${where} (${this.id}).`, {
        hint: AUTH_HINT,
        cause: error,
      });
    }
    return error instanceof Error ? error : new Error(String(error));
  }
}
