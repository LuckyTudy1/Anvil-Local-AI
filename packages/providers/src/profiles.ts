import type { ModelProfile, ModelTier, ProfileOverride } from '@anvil/core';

/**
 * Built-in model profiles. A profile says how to drive a model (context size
 * to request, sampling temperature, tool-call mode, edit format), tuned for
 * running locally on consumer hardware. Patterns are matched case-insensitively
 * against the model name; `*` matches any run of characters. The most specific
 * pattern (most literal characters) wins, then user overrides from config are
 * applied the same way.
 *
 * Context windows are deliberately conservative: the KV cache for a 32k
 * context on a 14B model costs several GB, and Ollama silently truncates the
 * prompt when num_ctx is too small. Raise them in config if you have the RAM.
 */

type PartialProfile = Partial<ModelProfile>;

export const DEFAULT_PROFILE: ModelProfile = {
  contextWindow: 16_384,
  maxOutputTokens: 4096,
  temperature: 0.2,
  toolMode: 'text',
  editFormat: 'search_replace',
  tier: 'medium',
  reasoning: 'none',
};

export const BUILTIN_PROFILES: ReadonlyArray<readonly [pattern: string, profile: PartialProfile]> =
  [
    // Qwen 2.5 Coder: the workhorse local coding family. Native tool calls work
    // through Ollama's template, but code inside JSON strings degrades; text mode.
    ['qwen2.5-coder*', { contextWindow: 32_768, temperature: 0.2 }],
    // Qwen3 hybrid-thinking models emit <think> blocks unless told not to.
    ['qwen3*', { temperature: 0.6, reasoning: 'think-tags' }],
    ['qwen3*instruct-2507*', { temperature: 0.7, reasoning: 'none' }],
    // Qwen3-Coder emits its own <function=…> XML format, which the text parser accepts.
    ['qwen3-coder*', { contextWindow: 32_768, temperature: 0.7, reasoning: 'none' }],
    ['deepseek-coder-v2*', { temperature: 0.2 }],
    ['deepseek-r1*', { temperature: 0.6, reasoning: 'think-tags' }],
    ['codestral*', { contextWindow: 32_768, temperature: 0.2 }],
    // Devstral is trained for agentic coding with tool calls.
    ['devstral*', { contextWindow: 32_768, temperature: 0.15, toolMode: 'native' }],
    ['mistral*', { temperature: 0.2 }],
    ['llama3*', { temperature: 0.2 }],
    ['gemma3*', { temperature: 0.3 }],
    ['gpt-oss*', { contextWindow: 32_768, reasoning: 'native', toolMode: 'native', tier: 'large' }],
    // Hosted Claude models (anthropic provider). The window could be 1M; 200K
    // keeps the cost of a long session bounded, and is raised in config.
    // Thinking is adaptive and counts against max output, hence 32K.
    [
      'claude-*',
      {
        contextWindow: 200_000,
        maxOutputTokens: 32_000,
        toolMode: 'native',
        tier: 'large',
        reasoning: 'native',
        effort: 'high',
      },
    ],
    // Recalibrated effort levels: medium suits agentic coding on this model.
    ['claude-sonnet-5-5*', { effort: 'medium' }],
    // Before 4.6: no adaptive thinking, and most reject effort.
    ['claude-3*', { reasoning: 'none', effort: undefined, maxOutputTokens: 8192 }],
    ['claude-*-4-5*', { reasoning: 'none', effort: undefined }],
    ['claude-*-4-1*', { reasoning: 'none', effort: undefined }],
    ['claude-*-4-0*', { reasoning: 'none', effort: undefined }],
    ['claude-*-4-2025*', { reasoning: 'none', effort: undefined }],
    [
      'gpt-4*',
      { contextWindow: 128_000, maxOutputTokens: 8192, toolMode: 'native', tier: 'large' },
    ],
    [
      'gpt-5*',
      { contextWindow: 200_000, maxOutputTokens: 8192, toolMode: 'native', tier: 'large' },
    ],
  ];

function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .toLowerCase()
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${escaped}$`);
}

function specificity(pattern: string): number {
  return pattern.replace(/\*/g, '').length;
}

/**
 * Guess the tier from a parameter count in the model name ("7b", "14B",
 * "30b-a3b"). Mixture-of-experts names report total parameters first, which is
 * the right signal for capability.
 */
export function tierFromName(model: string): ModelTier | undefined {
  const match = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)\s*b(?![a-z])/i.exec(model.replace(/:/g, '-'));
  if (!match?.[1]) return undefined;
  const billions = Number(match[1]);
  if (billions < 10) return 'small';
  if (billions < 25) return 'medium';
  return 'large';
}

function overrideToPartial(override: ProfileOverride): PartialProfile {
  const out: PartialProfile = {};
  if (override.context_window !== undefined) out.contextWindow = override.context_window;
  if (override.max_output_tokens !== undefined) out.maxOutputTokens = override.max_output_tokens;
  if (override.temperature !== undefined) out.temperature = override.temperature;
  if (override.tool_mode !== undefined) out.toolMode = override.tool_mode;
  if (override.edit_format !== undefined) out.editFormat = override.edit_format;
  if (override.tier !== undefined) out.tier = override.tier;
  if (override.reasoning !== undefined) out.reasoning = override.reasoning;
  if (override.effort !== undefined) out.effort = override.effort;
  return out;
}

function matching<T>(
  model: string,
  entries: ReadonlyArray<readonly [string, T]>,
): Array<readonly [string, T]> {
  const name = model.toLowerCase();
  return entries
    .filter(([pattern]) => patternToRegExp(pattern).test(name))
    .sort(([a], [b]) => specificity(a) - specificity(b));
}

export interface ResolveProfileOptions {
  /** [profiles] table from config, keyed by model name or glob. */
  overrides?: Record<string, ProfileOverride>;
  /** Facts the server reported, e.g. Ollama's context_length. Lowest precedence. */
  detected?: PartialProfile;
}

/**
 * Resolve the profile for a model. Precedence, lowest first: defaults, tier
 * guessed from the name, server-detected facts, built-in profiles (least to
 * most specific), user overrides (least to most specific).
 */
export function resolveProfile(model: string, options: ResolveProfileOptions = {}): ModelProfile {
  let profile: ModelProfile = { ...DEFAULT_PROFILE };
  const tier = tierFromName(model);
  if (tier) profile.tier = tier;
  if (tier === 'large') profile.contextWindow = 32_768;
  if (options.detected) {
    const { contextWindow, ...rest } = options.detected;
    profile = { ...profile, ...rest };
    // A server's maximum context is an upper bound, not a recommendation.
    if (contextWindow !== undefined) {
      profile.contextWindow = Math.min(profile.contextWindow, contextWindow);
    }
  }
  for (const [, partial] of matching(model, BUILTIN_PROFILES)) {
    profile = { ...profile, ...partial };
  }
  if (options.detected?.contextWindow !== undefined) {
    profile.contextWindow = Math.min(profile.contextWindow, options.detected.contextWindow);
  }
  const userEntries = Object.entries(options.overrides ?? {});
  for (const [, override] of matching(model, userEntries)) {
    profile = { ...profile, ...overrideToPartial(override) };
  }
  return profile;
}
