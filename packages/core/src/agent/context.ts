import type { Message, ModelProfile, ToolSpec } from '../model.js';
import type { TokenCounter } from './tokens.js';

/**
 * Fit the conversation into the model's context window.
 *
 * M1 strategy, cheapest first: replace the content of old tool results with a
 * one-line stub ("[read_file output removed to save space]"), oldest first,
 * never touching the system prompt, the first user message (the task) or the
 * most recent turns. Summarising compaction (M2) builds on this.
 */

export interface ContextBudget {
  /** Tokens available for the prompt (window minus reply reservation and margin). */
  inputTokens: number;
}

export function contextBudget(profile: ModelProfile): ContextBudget {
  const reserve = Math.min(profile.maxOutputTokens, Math.floor(profile.contextWindow / 4));
  return { inputTokens: Math.floor((profile.contextWindow - reserve) * 0.95) };
}

/** Index of the first message that must be kept verbatim (the last `keep` tool results onwards). */
function protectedFrom(messages: readonly Message[], keepRecentResults: number): number {
  let seen = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === 'tool') {
      seen++;
      if (seen >= keepRecentResults) return i;
    }
  }
  return 0;
}

export interface FitResult {
  messages: Message[];
  estimatedTokens: number;
  stubbed: number;
}

export function fitToContext(
  messages: readonly Message[],
  tools: readonly ToolSpec[],
  budget: ContextBudget,
  counter: TokenCounter,
  keepRecentResults = 4,
): FitResult {
  const toolTokens = counter.estimateTools(tools);
  let estimated = counter.estimateMessages(messages) + toolTokens;
  if (estimated <= budget.inputTokens)
    return { messages: [...messages], estimatedTokens: estimated, stubbed: 0 };

  const out = messages.map((m) => ({ ...m }));
  const limit = protectedFrom(out, keepRecentResults);
  let stubbed = 0;
  for (let i = 0; i < limit && estimated > budget.inputTokens; i++) {
    const m = out[i]!;
    if (m.role !== 'tool' || m.content.startsWith('[')) continue;
    const before = counter.estimate(m.content);
    m.content = `[${m.name} output removed to save space; run it again if you need it]`;
    estimated -= before - counter.estimate(m.content);
    stubbed++;
  }
  return { messages: out, estimatedTokens: estimated, stubbed };
}
