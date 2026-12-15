import type { ChatEvent, ChatRequest, ModelInfo, ModelProvider } from './model.js';

/**
 * A provider that replays a script, for testing the agent loop and anything
 * built on it without a model. Each chat() call consumes the next entry; an
 * entry is a list of events or a function of the request (to assert on what
 * the agent sent). A final `done` event is added when the entry has none.
 */
export type ScriptStep = ChatEvent[] | ((request: ChatRequest) => ChatEvent[]);

export class ScriptedProvider implements ModelProvider {
  readonly id = 'scripted';
  readonly requests: ChatRequest[] = [];
  private index = 0;

  constructor(private readonly script: ScriptStep[]) {}

  get remaining(): number {
    return this.script.length - this.index;
  }

  listModels(): Promise<ModelInfo[]> {
    return Promise.resolve([{ id: 'scripted' }]);
  }

  async *chat(request: ChatRequest, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    // Snapshot the messages: the agent keeps mutating its history afterwards.
    this.requests.push({ ...request, messages: request.messages.map((m) => ({ ...m })) });
    const step = this.script[this.index++];
    if (step === undefined)
      throw new Error(`ScriptedProvider: no step ${this.index} in the script`);
    const events = typeof step === 'function' ? step(request) : step;
    for (const event of events) {
      if (signal?.aborted) {
        yield { type: 'done', stopReason: 'aborted' };
        return;
      }
      await Promise.resolve();
      yield event;
    }
    if (events.at(-1)?.type !== 'done') {
      const hasCalls = events.some((e) => e.type === 'tool_call');
      yield { type: 'done', stopReason: hasCalls ? 'tool_calls' : 'end_turn' };
    }
  }
}

/** Shorthand for a scripted tool call event. */
export function scriptedCall(
  name: string,
  args: Record<string, unknown>,
  id = `call_${name}_${Math.random().toString(36).slice(2, 8)}`,
): ChatEvent {
  return { type: 'tool_call', call: { id, name, arguments: args } };
}

export function scriptedText(text: string): ChatEvent {
  return { type: 'text', delta: text };
}
