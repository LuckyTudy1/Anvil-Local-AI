import { AnvilError, type ModelProvider, type ProviderConfig } from '@anvil/core';
import type { HttpClient } from './http.js';
import { AnthropicProvider } from './anthropic.js';
import { OllamaProvider } from './ollama.js';
import { OpenAICompatibleProvider } from './openai-compatible.js';

/** Instantiate the adapter for a configured provider entry. */
export function createProvider(
  id: string,
  config: ProviderConfig,
  env: NodeJS.ProcessEnv = process.env,
  http?: HttpClient,
): ModelProvider {
  let apiKey: string | undefined;
  if (config.api_key_env !== undefined) {
    apiKey = env[config.api_key_env];
    if (apiKey === undefined || apiKey.length === 0) {
      throw new AnvilError(
        `Provider "${id}" expects an API key in the environment variable ${config.api_key_env}, but it is not set.`,
      );
    }
  }
  const common = { baseUrl: config.base_url, headers: config.headers, http };
  switch (config.type) {
    case 'ollama':
      return new OllamaProvider(id, common);
    case 'openai-compatible':
      return new OpenAICompatibleProvider(id, { ...common, apiKey });
    case 'anthropic':
      return new AnthropicProvider(id, {
        baseUrl: config.base_url,
        ...(apiKey !== undefined ? { apiKey } : {}),
        ...(config.headers ? { headers: config.headers } : {}),
      });
  }
}
