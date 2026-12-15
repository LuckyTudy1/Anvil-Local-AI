import type { ModelInfo, ProviderConfig } from '@anvil/core';
import type { HttpClient } from './http.js';
import { createProvider } from './registry.js';

/**
 * Find local model servers. Probes every configured provider that points at
 * this machine (by default Ollama :11434, LM Studio :1234, llama.cpp :8080)
 * in parallel with a short timeout. Remote providers are never probed, so
 * detection cannot send anything off the machine.
 */

export interface DetectedServer {
  providerId: string;
  baseUrl: string;
  models: ModelInfo[];
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

export function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export async function detectLocalServers(
  providers: Record<string, ProviderConfig>,
  options: { timeoutMs?: number; http?: HttpClient } = {},
): Promise<DetectedServer[]> {
  const timeoutMs = options.timeoutMs ?? 1500;
  const probes = Object.entries(providers)
    .filter(([, config]) => isLocalUrl(config.base_url) && config.api_key_env === undefined)
    .map(async ([id, config]): Promise<DetectedServer | undefined> => {
      try {
        const provider = createProvider(id, config, {}, options.http);
        const models = await provider.listModels(AbortSignal.timeout(timeoutMs));
        return { providerId: id, baseUrl: config.base_url, models };
      } catch {
        return undefined;
      }
    });
  return (await Promise.all(probes)).filter((s): s is DetectedServer => s !== undefined);
}
