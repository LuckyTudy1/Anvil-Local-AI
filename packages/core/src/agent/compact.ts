import type { Message, ModelProfile, ModelProvider } from '../model.js';
import { truncateMiddle } from '../util/text.js';
import type { TokenCounter } from './tokens.js';

/**
 * Summarising compaction (M2). When stubbing old tool results is not enough,
 * the older part of the conversation is replaced by a summary that the model
 * itself writes. The most recent messages stay verbatim, and the user's
 * current request is always kept word for word: losing a requirement to a
 * lossy summary is the classic failure of compaction.
 */

export const SUMMARY_PREFIX = '[Summary of the earlier conversation]';

export interface CompactionPlan {
  /** Messages (after the system prompt) to summarise: history[1..cut). */
  cut: number;
  /** The user's current request, if it falls inside the summarised part. */
  request?: Message;
}

/**
 * Choose where to cut: keep roughly `keepFraction` of the budget as verbatim
 * recent history, starting at a user or assistant message so that tool
 * results stay with their calls.
 */
export function planCompaction(
  messages: readonly Message[],
  counter: TokenCounter,
  inputBudget: number,
  keepFraction = 0.35,
): CompactionPlan | undefined {
  const keepTokens = inputBudget * keepFraction;
  let tail = 0;
  let cut = messages.length;
  for (let i = messages.length - 1; i >= 1; i--) {
    tail += 4 + counter.estimate(messages[i]!.content);
    if (tail > keepTokens) break;
    cut = i;
  }
  // Keep at least the last message; never start the tail with a tool result.
  cut = Math.min(cut, messages.length - 1);
  while (cut > 1 && messages[cut]!.role === 'tool') cut--;
  if (cut <= 2) return undefined; // nothing worth summarising

  let lastUser: Message | undefined;
  for (let i = cut - 1; i >= 1; i--) {
    const m = messages[i]!;
    if (m.role === 'user' && !m.content.startsWith(SUMMARY_PREFIX)) {
      lastUser = m;
      break;
    }
  }
  // Only needed when no user message survives in the tail.
  const tailHasUser = messages.slice(cut).some((m) => m.role === 'user');
  return { cut, ...(lastUser && !tailHasUser ? { request: lastUser } : {}) };
}

/** Render messages as a plain transcript for the summariser, bounded in size. */
export function transcriptForSummary(messages: readonly Message[], maxChars: number): string {
  const parts = messages.map((m) => {
    switch (m.role) {
      case 'system':
        return '';
      case 'user':
        return `USER:\n${truncateMiddle(m.content, 3000)}`;
      case 'assistant': {
        const calls = (m.toolCalls ?? []).map(
          (c) => `[called ${c.name} ${truncateMiddle(JSON.stringify(c.arguments), 600)}]`,
        );
        return `ASSISTANT:\n${[truncateMiddle(m.content.trim(), 2000), ...calls].filter(Boolean).join('\n')}`;
      }
      case 'tool':
        return `RESULT of ${m.name}${m.isError ? ' (error)' : ''}:\n${truncateMiddle(m.content, 800)}`;
    }
  });
  return truncateMiddle(
    parts.filter(Boolean).join('\n\n'),
    maxChars,
    'part of the middle of the session was left out',
  );
}

export interface CompactionResult {
  messages: Message[];
  summary: string;
  beforeTokens: number;
  afterTokens: number;
}

/**
 * Summarise history[1..cut) with the model and return the new history.
 * Throws if the model call fails; the caller keeps the old history then.
 */
export async function compactHistory(options: {
  messages: readonly Message[];
  plan: CompactionPlan;
  provider: ModelProvider;
  model: string;
  profile: ModelProfile;
  prompt: string;
  counter: TokenCounter;
  signal: AbortSignal;
}): Promise<CompactionResult> {
  const { messages, plan, profile } = options;
  const older = messages.slice(1, plan.cut);
  const transcriptBudget = Math.floor(profile.contextWindow * 3.5 * 0.55);
  const transcript = transcriptForSummary(older, transcriptBudget);

  let summary = '';
  for await (const event of options.provider.chat(
    {
      model: options.model,
      messages: [
        { role: 'system', content: options.prompt },
        { role: 'user', content: `Summarise this session:\n\n${transcript}` },
      ],
      profile: { ...profile, temperature: Math.min(profile.temperature, 0.2) },
    },
    options.signal,
  )) {
    if (event.type === 'text') summary += event.delta;
  }
  summary = summary.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (summary.length < 20) throw new Error('the summary came back empty');

  const content = plan.request
    ? `${SUMMARY_PREFIX}\nThe user's current request, word for word:\n${plan.request.content}\n\nWork so far:\n${summary}`
    : `${SUMMARY_PREFIX}\n${summary}`;
  const next: Message[] = [messages[0]!, { role: 'user', content }, ...messages.slice(plan.cut)];
  return {
    messages: next,
    summary,
    beforeTokens: options.counter.estimateMessages(messages),
    afterTokens: options.counter.estimateMessages(next),
  };
}
