import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigSchema, DEFAULT_PROVIDERS, type LoadedConfig } from '@anvil/core';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveModelChoice } from '../src/setup.js';

let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

/** A stand-in for api.anthropic.com that knows one model. */
async function fakeAnthropic(): Promise<string> {
  server = createServer((req, res) => {
    res.writeHead(req.url === '/v1/models/claude-opus-5-5' ? 200 : 404, {
      'content-type': 'application/json',
    });
    res.end(
      JSON.stringify({
        type: 'model',
        id: 'claude-opus-5-5',
        display_name: 'Claude Opus 5.5',
        created_at: '2026-01-01T00:00:00Z',
        max_input_tokens: 1_000_000,
      }),
    );
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function loaded(model: { provider?: string; name?: string }): Promise<LoadedConfig> {
  const url = await fakeAnthropic();
  const config = ConfigSchema.parse({
    model,
    providers: {
      ...DEFAULT_PROVIDERS,
      anthropic: { ...DEFAULT_PROVIDERS.anthropic, base_url: url },
    },
  });
  return { config, sources: [], warnings: [], projectTrusted: false, home: '/nonexistent' };
}

const io = { info: () => undefined };

describe('resolveModelChoice with hosted providers', () => {
  it('uses the provider default model when only the provider is given', async () => {
    const choice = await resolveModelChoice(await loaded({ provider: 'anthropic' }), io);
    expect(choice.providerId).toBe('anthropic');
    expect(choice.model).toBe('claude-opus-5-5');
    // The 1M window the API reports does not raise the 200K profile.
    expect(choice.profile.contextWindow).toBe(200_000);
  });

  it('picks the anthropic provider for a claude model name', async () => {
    const choice = await resolveModelChoice(await loaded({ name: 'claude-opus-5-5' }), io);
    expect(choice.providerId).toBe('anthropic');
    expect(choice.profile.toolMode).toBe('native');
  });

  it('asks for a model when a remote provider has no default', async () => {
    await expect(resolveModelChoice(await loaded({ provider: 'openai' }), io)).rejects.toThrow(
      /Choose a model for openai/,
    );
  });
});
