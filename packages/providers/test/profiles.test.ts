import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, resolveProfile, tierFromName } from '../src/profiles.js';

describe('tierFromName', () => {
  it.each([
    ['qwen2.5-coder:7b', 'small'],
    ['Qwen3-4B-Instruct-2507-Q4_K_M.gguf', 'small'],
    ['deepseek-coder-v2:16b', 'medium'],
    ['qwen2.5-coder:32b-instruct-q4_K_M', 'large'],
    ['qwen3-coder:30b-a3b', 'large'],
    ['llama3.1:8b', 'small'],
    ['codestral', undefined],
  ])('%s → %s', (name, tier) => {
    expect(tierFromName(name)).toBe(tier);
  });
});

describe('resolveProfile', () => {
  it('falls back to defaults for an unknown model', () => {
    expect(resolveProfile('mystery-model')).toEqual(DEFAULT_PROFILE);
  });

  it('applies the most specific built-in last', () => {
    const generic = resolveProfile('qwen3:8b');
    const instruct = resolveProfile('qwen3-4b-instruct-2507');
    expect(generic.reasoning).toBe('think-tags');
    expect(instruct.reasoning).toBe('none');
    expect(instruct.tier).toBe('small');
  });

  it('caps the context window at what the server reports', () => {
    expect(
      resolveProfile('qwen2.5-coder:7b', { detected: { contextWindow: 4096 } }).contextWindow,
    ).toBe(4096);
  });

  it('lets user overrides win, most specific last', () => {
    const profile = resolveProfile('qwen2.5-coder:14b', {
      overrides: {
        'qwen2.5-coder:*': { context_window: 12_000, tool_mode: 'native' },
        'qwen2.5-coder:14b': { context_window: 24_000 },
      },
    });
    expect(profile.contextWindow).toBe(24_000);
    expect(profile.toolMode).toBe('native');
    expect(profile.tier).toBe('medium');
  });
});
