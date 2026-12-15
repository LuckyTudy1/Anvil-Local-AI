/**
 * The model-facing contract: canonical messages, streamed chat events, and the
 * ModelProvider interface every adapter implements.
 *
 * Messages are stored in this protocol-agnostic form. Adapters render them to
 * their wire format (OpenAI tool_calls, Ollama tool_name, or Anvil's text
 * protocol), which is what makes switching models mid-session possible.
 */

export interface ToolCall {
  /** Unique within a session. Adapters synthesise one when the server does not. */
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface SystemMessage {
  role: 'system';
  content: string;
}

export interface UserMessage {
  role: 'user';
  content: string;
}

export interface AssistantMessage {
  role: 'assistant';
  content: string;
  toolCalls?: ToolCall[];
  /** The adapter's own wire form of this turn, for replaying it exactly (D-026). */
  replay?: ProviderReplay;
}

/**
 * An assistant turn as one adapter's API returned it, e.g. Anthropic content
 * blocks with signed thinking. The canonical fields above stay the source of
 * truth: the adapter that wrote this replays it only while it still matches
 * them and the conversation before it is unchanged. Other adapters ignore it.
 */
export interface ProviderReplay {
  /** The adapter that wrote it, e.g. "anthropic". */
  format: string;
  /** The model that produced the turn. */
  model: string;
  /** Fingerprint of the request that produced it (system, tools, earlier messages). */
  prefix: string;
  /** The turn in the adapter's wire format, as JSON. */
  content: unknown;
}

export interface ToolResultMessage {
  role: 'tool';
  toolCallId: string;
  name: string;
  content: string;
  isError?: boolean;
}

export type Message = SystemMessage | UserMessage | AssistantMessage | ToolResultMessage;

/** What a provider needs to know about a tool: a name, prose, and JSON Schema. */
export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema (draft 2020-12 subset) of the tool's input object. */
  parameters: JsonSchema;
  /** Literal example arguments, rendered into the text protocol's tool docs. */
  example?: Record<string, string>;
  /**
   * Parameters whose values are code or file content: whitespace inside them is
   * significant, so parsers must not trim them.
   */
  rawParams?: string[];
  /**
   * Alternative argument names models commonly use, mapped to the real name,
   * e.g. { old_string: 'search', file_path: 'path' }.
   */
  argAliases?: Record<string, string>;
  /** Alternative tool names models commonly use, e.g. ['write_to_file']. */
  nameAliases?: string[];
}

export type JsonSchema = Record<string, unknown>;

export interface Usage {
  /** Every prompt token, cached or not. */
  inputTokens: number;
  outputTokens: number;
  /** Prompt tokens read from the server's prompt cache, when reported. */
  cachedInputTokens?: number;
  /** Wall time the server spent generating, when reported. */
  generationMs?: number;
}

export type StopReason = 'end_turn' | 'tool_calls' | 'max_tokens' | 'stop_sequence' | 'aborted';

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; call: ToolCall }
  /** The model tried to call a tool but the call could not be parsed or repaired. */
  | { type: 'tool_call_error'; raw: string; error: string }
  | { type: 'usage'; usage: Usage }
  /** The turn in the adapter's wire format, to store on the assistant message. */
  | { type: 'replay'; replay: ProviderReplay }
  | { type: 'done'; stopReason: StopReason };

export type ToolMode = 'native' | 'text';
export type EditFormat = 'search_replace' | 'whole_file' | 'udiff';
export type ModelTier = 'small' | 'medium' | 'large';
export type ReasoningStyle = 'none' | 'think-tags' | 'native';
/** How much a hosted model thinks before answering (Anthropic's output_config.effort). */
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/**
 * How to drive a model. Profiles describe behaviour we have to adapt to, not
 * marketing facts about the model.
 */
export interface ModelProfile {
  /** Context window we ask the server for (Ollama's num_ctx default is tiny). */
  contextWindow: number;
  maxOutputTokens: number;
  temperature: number;
  toolMode: ToolMode;
  editFormat: EditFormat;
  /** Drives how many tools are offered and how verbose prompts are. */
  tier: ModelTier;
  reasoning: ReasoningStyle;
  /** Reasoning effort for providers that take one; unset means the server's default. */
  effort?: Effort;
}

export interface ChatRequest {
  model: string;
  messages: Message[];
  tools?: ToolSpec[];
  profile: ModelProfile;
  /** Extra stop sequences on top of what the adapter adds. */
  stop?: string[];
}

export interface ModelInfo {
  id: string;
  /** Human-readable details such as parameter count and quantisation. */
  details?: string;
  contextWindow?: number;
  supportsTools?: boolean;
}

/** What a server can tell us about a loaded model; fills gaps in the profile. */
export interface ModelFacts {
  /** The context the server will actually serve (n_ctx), or the model maximum. */
  contextWindow?: number;
  supportsTools?: boolean;
}

export interface ModelProvider {
  /** Name of the provider entry in config, e.g. "ollama". */
  readonly id: string;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  /** Best-effort model facts; resolves to {} when the server cannot say. */
  describeModel?(model: string, signal?: AbortSignal): Promise<ModelFacts>;
  /**
   * Stream a chat completion. Implementations must:
   * - emit `tool_call` only for complete, parsed calls;
   * - emit exactly one `done` event last (unless they throw);
   * - stop promptly and emit `done` with `aborted` when the signal fires.
   */
  chat(request: ChatRequest, signal?: AbortSignal): AsyncIterable<ChatEvent>;
}
