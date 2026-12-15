import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  AnvilError,
  BRAND,
  globalConfigPath,
  type LoadedConfig,
  type ModelProfile,
  type ModelProvider,
} from '@anvil/core';
import {
  createProvider,
  detectLocalServers,
  isLocalUrl,
  resolveProfile,
  tierFromName,
  type DetectedServer,
} from '@anvil/providers';

/** The model a session will use, fully resolved. */
export interface ModelChoice {
  providerId: string;
  provider: ModelProvider;
  model: string;
  profile: ModelProfile;
}

export interface SetupIO {
  /** Ask a question; undefined when not interactive. */
  ask?: (question: string) => Promise<string>;
  info: (line: string) => void;
}

const NO_SERVER_HINT = [
  'Anvil runs against a local model server. Pick one:',
  '  • Ollama (recommended): install from https://ollama.com, then `ollama pull qwen2.5-coder:7b`',
  '  • LM Studio: load a model and start the local server (port 1234)',
  '  • llama.cpp: `llama-server -m model.gguf --port 8080`',
  'Then run `anvil doctor` to check.',
].join('\n');

/** Higher is better: prefer coding models, then larger ones, capped where CPUs stop coping. */
export function recommendScore(model: string): number {
  const name = model.toLowerCase();
  if (/embed|nomic|bge|minilm|rerank|whisper|vision|llava/.test(name)) return -100;
  const coder = /coder|code|devstral|codestral/.test(name) ? 20 : 0;
  const billions = Number(/(\d+(?:\.\d+)?)b(?![a-z])/i.exec(name.replace(/:/g, '-'))?.[1] ?? 7);
  return coder + Math.min(billions, 32);
}

export interface Candidate {
  providerId: string;
  model: string;
  details: string | undefined;
}

export function candidates(servers: DetectedServer[]): Candidate[] {
  return servers
    .flatMap((s) =>
      s.models.map((m) => ({ providerId: s.providerId, model: m.id, details: m.details })),
    )
    .filter((c) => recommendScore(c.model) > -100)
    .sort((a, b) => recommendScore(b.model) - recommendScore(a.model));
}

/**
 * Remember the chosen model in ~/.anvil/config.toml without disturbing the
 * user's comments: a new file is written from a template, an existing file
 * without a [model] table gets one appended, and an existing [model] table is
 * left alone (we tell the user instead).
 */
export async function saveDefaultModel(
  home: string,
  providerId: string,
  model: string,
): Promise<string> {
  const file = globalConfigPath(home);
  const section = `[model]\nprovider = ${JSON.stringify(providerId)}\nname = ${JSON.stringify(model)}\n`;
  let existing: string | undefined;
  try {
    existing = await readFile(file, 'utf8');
  } catch {
    existing = undefined;
  }
  if (existing === undefined) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(
      file,
      `# ${BRAND.name} global configuration. See docs/configuration.md for all options.\n\n${section}`,
    );
    return `Saved ${model} as the default in ${file}.`;
  }
  if (/^\s*\[model\]\s*$/m.test(existing)) {
    return `Your ${file} already has a [model] table; edit it to make ${model} the default.`;
  }
  await appendFile(file, `${existing.endsWith('\n') ? '' : '\n'}\n${section}`);
  return `Saved ${model} as the default in ${file}.`;
}

async function detectedProfileFacts(provider: ModelProvider, model: string) {
  try {
    const facts = await provider.describeModel?.(model, AbortSignal.timeout(5000));
    return facts?.contextWindow !== undefined ? { contextWindow: facts.contextWindow } : undefined;
  } catch {
    return undefined;
  }
}

async function finish(
  loaded: LoadedConfig,
  providerId: string,
  model: string,
): Promise<ModelChoice> {
  const providerConfig = loaded.config.providers[providerId];
  if (!providerConfig) throw new AnvilError(`Unknown provider "${providerId}".`);
  const provider = createProvider(providerId, providerConfig);
  const detected = await detectedProfileFacts(provider, model);
  const profile = resolveProfile(model, {
    overrides: loaded.config.profiles,
    ...(detected ? { detected } : {}),
  });
  return { providerId, provider, model, profile };
}

/**
 * Work out which provider and model to use: from config if fully specified,
 * otherwise by probing local servers. On first run in a terminal the user
 * picks from what was found and can save it as the default.
 */
export async function resolveModelChoice(loaded: LoadedConfig, io: SetupIO): Promise<ModelChoice> {
  const { providers } = loaded.config;
  let { provider: providerId, name } = loaded.config.model;
  // A Claude model can only be on Anthropic's API; naming one chooses it.
  if (providerId === undefined && name?.startsWith('claude-') && providers.anthropic) {
    providerId = 'anthropic';
  }
  if (providerId !== undefined && name === undefined) name = providers[providerId]?.default_model;
  if (providerId !== undefined && name !== undefined) return finish(loaded, providerId, name);
  if (providerId !== undefined && !isLocalUrl(providers[providerId]?.base_url ?? '')) {
    throw new AnvilError(`Choose a model for ${providerId} with --model.`, {
      hint: `Or set default_model under [providers.${providerId}] in ${globalConfigPath(loaded.home)}.`,
    });
  }

  const searchIn =
    providerId !== undefined
      ? { [providerId]: loaded.config.providers[providerId]! }
      : loaded.config.providers;
  const servers = await detectLocalServers(searchIn);
  if (servers.length === 0) {
    throw new AnvilError('No running model server was found.', { hint: NO_SERVER_HINT });
  }

  if (name !== undefined) {
    const host = servers.find((s) => s.models.some((m) => m.id === name));
    if (!host) {
      throw new AnvilError(`Model "${name}" was not found on any running server.`, {
        hint: `Found: ${servers.map((s) => `${s.providerId} (${s.models.map((m) => m.id).join(', ') || 'no models'})`).join('; ')}.`,
      });
    }
    return finish(loaded, host.providerId, name);
  }

  const options = candidates(servers);
  if (options.length === 0) {
    throw new AnvilError('A model server is running but has no chat models installed.', {
      hint: 'With Ollama: `ollama pull qwen2.5-coder:7b` (or :14b / :32b if you have the memory).',
    });
  }

  if (!io.ask) {
    const pick = options[0]!;
    io.info(
      `Using ${pick.model} on ${pick.providerId} (no model configured; pass --model to choose).`,
    );
    return finish(loaded, pick.providerId, pick.model);
  }

  io.info('Found these models:');
  options.forEach((c, i) => {
    const tier = tierFromName(c.model);
    const extra = [c.details, tier ? `${tier} tier` : undefined].filter(Boolean).join(', ');
    io.info(
      `  ${i + 1}. ${c.model} (${c.providerId}${extra ? `, ${extra}` : ''})${i === 0 ? '  ← recommended' : ''}`,
    );
  });
  const answer = (await io.ask(`Pick a model [1-${options.length}, default 1]: `)).trim();
  const index = answer === '' ? 0 : Number(answer) - 1;
  const pick = options[index];
  if (!Number.isInteger(index) || !pick)
    throw new AnvilError(`"${answer}" is not one of the listed numbers.`);
  const save = (await io.ask('Save as your default model? [Y/n]: ')).trim().toLowerCase();
  if (save === '' || save === 'y' || save === 'yes') {
    io.info(await saveDefaultModel(loaded.home, pick.providerId, pick.model));
  }
  return finish(loaded, pick.providerId, pick.model);
}
