import type { ChatEvent, ChatRequest, Message, StopReason, ToolSpec } from '@anvil/core';
import { PlainText, ThinkTagSplitter, type ContentProcessor } from './content.js';
import {
  TEXT_PROTOCOL_STOPS,
  TextToolCallParser,
  toTextProtocolMessages,
} from './text-protocol/index.js';

/**
 * Shared by all adapters: decide what goes on the wire for a request and how
 * the streamed text comes back.
 *
 * In text mode, tools are described in the system prompt and history is
 * rendered as text. In native mode, tools go in the API's tools field, but the
 * text parser still runs over the content because local servers sometimes
 * leak tool calls into it (template mismatches, truncated special tokens).
 */
export interface PreparedRequest {
  messages: Message[];
  /** Tools to send in the API's native field, if any. */
  nativeTools: ToolSpec[] | undefined;
  stop: string[];
  processor: ContentProcessor;
}

export function prepareRequest(request: ChatRequest): PreparedRequest {
  const tools = request.tools ?? [];
  const textMode = request.profile.toolMode === 'text' && tools.length > 0;
  const tail = tools.length > 0 ? new TextToolCallParser(tools) : new PlainText();
  return {
    messages: textMode
      ? toTextProtocolMessages(request.messages, tools, request.profile.tier)
      : request.messages,
    nativeTools: !textMode && tools.length > 0 ? tools : undefined,
    stop: [...(request.stop ?? []), ...(textMode ? TEXT_PROTOCOL_STOPS : [])],
    processor: new ThinkTagSplitter(tail),
  };
}

/** Pick the stop reason, given whether any tool call was produced. */
export function finalStopReason(sawToolCall: boolean, serverReason: StopReason): StopReason {
  if (serverReason === 'aborted' || serverReason === 'max_tokens') return serverReason;
  return sawToolCall ? 'tool_calls' : serverReason;
}

export function hasToolCall(events: readonly ChatEvent[]): boolean {
  return events.some((e) => e.type === 'tool_call');
}
