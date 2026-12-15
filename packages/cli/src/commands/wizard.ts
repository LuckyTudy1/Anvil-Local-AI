import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { dirname } from 'node:path';
import {
  AnvilError,
  BRAND,
  errorMessage,
  globalConfigPath,
  type LoadedConfig,
  type ProviderConfig,
} from '@anvil/core';
import { detectLocalServers, isLocalUrl, type DetectedServer } from '@anvil/providers';
import { checkContainerRuntime } from '@anvil/tools';
import { candidates } from '../setup.js';

/**
 * `anvil setup`: pick a model (a local one that fits this machine, or a
 * hosted provider), optionally turn on the command sandbox, and write the
 * choices into ~/.anvil/config.toml.
 */

const GB = 1024 ** 3;

export interface Recommendation {
  model: string;
  why: string;
}

/**
 * The Ollama model to suggest for this much memory. Sizes are for the
 * default 4-bit downloads plus room for the context and everything else
 * running: about 5 GB for 7B and about 19 GB for the 30B mixture-of-experts
 * model, which runs at the speed of a 3B one.
 */
export function recommendLocalModel(totalMemBytes: number): Recommendation {
  const gb = Math.round(totalMemBytes / GB);
  if (gb < 10) {
    return {
      model: 'qwen2.5-coder:3b',
      why: `${gb} GB of memory fits a 3B model; expect it to manage small, well-described tasks only.`,
    };
  }
  if (gb < 28) {
    return { model: 'qwen2.5-coder:7b', why: `${gb} GB of memory fits a 7B coding model.` };
  }
  return {
    model: 'qwen3-coder:30b',
    why: `${gb} GB of memory fits qwen3-coder:30b, which only runs 3B parameters per token, so it is fast too.`,
  };
}

/**
 * Set keys in a `[table]` of a TOML file's text, keeping everything else:
 * comments, other keys of the table and other tables. A key already in the
 * table is replaced where it is; a missing table is appended.
 */
export function setTomlTable(
  text: string,
  table: string,
  entries: Record<string, string | boolean>,
): string {
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n');
  const render = (key: string) => `${key} = ${JSON.stringify(entries[key])}`;
  const escaped = table.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = lines.findIndex((l) => new RegExp(`^\\s*\\[${escaped}\\]\\s*(#.*)?$`).test(l));
  if (start === -1) {
    const block = [`[${table}]`, ...Object.keys(entries).map(render)];
    return [...lines, ...(lines.length > 0 ? [''] : []), ...block].join('\n') + '\n';
  }
  let end = start + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end]!)) end++;
  const missing = new Set(Object.keys(entries));
  for (let i = start + 1; i < end; i++) {
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(lines[i]!)?.[1];
    if (key !== undefined && missing.has(key)) {
      lines[i] = render(key);
      missing.delete(key);
    }
  }
  let insertAt = end;
  while (insertAt > start + 1 && lines[insertAt - 1]!.trim() === '') insertAt--;
  lines.splice(insertAt, 0, ...[...missing].map(render));
  return lines.join('\n') + '\n';
}

export interface WizardIO {
  ask: (question: string) => Promise<string>;
  info: (line: string) => void;
}

export interface WizardDeps {
  totalMemBytes: number;
  detect: (providers: Record<string, ProviderConfig>) => Promise<DetectedServer[]>;
  /** Whether a container runtime is ready for the sandbox. */
  dockerReady: () => Promise<boolean>;
  /** Download a model with Ollama's API. */
  pull: (baseUrl: string, model: string, progress: (line: string) => void) => Promise<void>;
  env: Record<string, string | undefined>;
}

export const defaultWizardDeps: WizardDeps = {
  totalMemBytes: totalmem(),
  detect: (providers) => detectLocalServers(providers),
  dockerReady: async () => (await checkContainerRuntime('docker')).ok,
  pull: ollamaPull,
  env: process.env,
};

const defaultSandbox = { image: 'node:22-bookworm' };

/** Pull a model through Ollama's /api/pull, reporting each new stage and every 10%. */
export async function ollamaPull(
  baseUrl: string,
  model: string,
  progress: (line: string) => void,
): Promise<void> {
  const response = await fetch(new URL('/api/pull', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, stream: true }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Ollama answered ${response.status}: ${await response.text()}`);
  }
  const decoder = new TextDecoder();
  let buffer = '';
  let lastStatus = '';
  let lastTenth = -1;
  for await (const chunk of response.body as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line === '') continue;
      const event = JSON.parse(line) as {
        status?: string;
        error?: string;
        total?: number;
        completed?: number;
      };
      if (event.error) throw new Error(event.error);
      const status = event.status ?? '';
      if (event.total && event.completed !== undefined) {
        const tenth = Math.floor((event.completed / event.total) * 10);
        if (tenth !== lastTenth || status !== lastStatus) {
          progress(`  ${status} ${tenth * 10}%`);
          lastTenth = tenth;
        }
      } else if (status !== lastStatus) {
        progress(`  ${status}`);
        lastTenth = -1;
      }
      lastStatus = status;
    }
  }
}

function yes(answer: string, byDefault: boolean): boolean {
  const a = answer.trim().toLowerCase();
  return a === '' ? byDefault : a === 'y' || a === 'yes';
}

interface ModelPick {
  provider: string;
  name: string;
}

async function pickHosted(
  loaded: LoadedConfig,
  io: WizardIO,
  env: WizardDeps['env'],
): Promise<ModelPick> {
  const hosted = Object.entries(loaded.config.providers).filter(([, c]) => !isLocalUrl(c.base_url));
  io.info('Hosted providers (your code and prompts are sent to them):');
  hosted.forEach(([id, c], i) => {
    const key =
      c.type === 'anthropic'
        ? 'ANTHROPIC_API_KEY or `ant auth login`'
        : (c.api_key_env ?? 'no key');
    io.info(`  ${i + 1}. ${id.padEnd(11)} ${c.base_url}  (${key})`);
  });
  const answer = (await io.ask(`Provider [1-${hosted.length}]: `)).trim();
  const entry = hosted[Number(answer) - 1];
  if (!entry) throw new AnvilError(`"${answer}" is not one of the listed numbers.`);
  const [provider, config] = entry;
  const suggested = config.default_model;
  const typed = (
    await io.ask(
      suggested ? `Model [${suggested}]: ` : 'Model name, exactly as the provider lists it: ',
    )
  ).trim();
  const name = typed || suggested;
  if (!name) throw new AnvilError('A model name is needed for a hosted provider.');
  if (config.type === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) {
      io.info('Before you start: sign in with `ant auth login`, or set ANTHROPIC_API_KEY.');
    }
  } else if (config.api_key_env && !env[config.api_key_env]) {
    io.info(
      `Before you start: set ${config.api_key_env} in your shell profile, e.g. export ${config.api_key_env}=…`,
    );
  }
  return { provider, name };
}

async function pickModel(
  loaded: LoadedConfig,
  io: WizardIO,
  deps: WizardDeps,
  rec: Recommendation,
): Promise<ModelPick | undefined> {
  io.info('Looking for model servers on this machine…');
  const servers = await deps.detect(loaded.config.providers);
  for (const s of servers) {
    io.info(`  ${s.providerId.padEnd(9)} ${s.baseUrl}  ${s.models.length} model(s)`);
  }
  const options = candidates(servers);
  const ollama = servers.find((s) => loaded.config.providers[s.providerId]?.type === 'ollama');
  const hasRecommended = options.some((o) => o.model === rec.model);

  if (options.length === 0) {
    if (ollama) {
      if (yes(await io.ask(`Ollama has no chat model. Download ${rec.model} now? [Y/n]: `), true)) {
        await deps.pull(ollama.baseUrl, rec.model, io.info);
        return { provider: ollama.providerId, name: rec.model };
      }
    } else {
      io.info(
        servers.length === 0
          ? 'No local model server is running. Install Ollama from https://ollama.com,'
          : 'The running server has no chat model. With Ollama, install one with',
      );
      io.info(
        `then run \`ollama pull ${rec.model}\` and \`${BRAND.bin} setup\` again. LM Studio and llama.cpp work too.`,
      );
    }
    if (!yes(await io.ask('Use a hosted provider instead? [y/N]: '), false)) return undefined;
    return pickHosted(loaded, io, deps.env);
  }

  io.info('Choose a model:');
  options.forEach((c, i) => {
    io.info(`  ${i + 1}. ${c.model} (${c.providerId})${i === 0 ? '  ← best match found' : ''}`);
  });
  const pullOption = ollama && !hasRecommended ? options.length + 1 : undefined;
  if (pullOption !== undefined) io.info(`  ${pullOption}. Download ${rec.model} with Ollama`);
  io.info('  h. A hosted provider (Anthropic, OpenAI, OpenRouter, Groq, DeepSeek)');
  const answer = (await io.ask('Choice [1]: ')).trim().toLowerCase();
  if (answer === 'h') return pickHosted(loaded, io, deps.env);
  const n = answer === '' ? 1 : Number(answer);
  if (pullOption !== undefined && n === pullOption) {
    await deps.pull(ollama!.baseUrl, rec.model, io.info);
    return { provider: ollama!.providerId, name: rec.model };
  }
  const pick = options[n - 1];
  if (!pick) throw new AnvilError(`"${answer}" is not one of the choices.`);
  return { provider: pick.providerId, name: pick.model };
}

export async function runSetupWizard(
  loaded: LoadedConfig,
  io: WizardIO,
  deps: WizardDeps = defaultWizardDeps,
): Promise<number> {
  const rec = recommendLocalModel(deps.totalMemBytes);
  io.info(`${BRAND.name} setup`);
  io.info(`Suggested local model: ${rec.model}. ${rec.why}`);

  const model = await pickModel(loaded, io, deps, rec);
  if (!model) {
    io.info('Nothing was changed.');
    return 1;
  }

  let sandbox: Record<string, string | boolean> | undefined;
  if (loaded.config.sandbox.mode === 'off' && (await deps.dockerReady())) {
    const answer = await io.ask(
      "Run the agent's shell commands in Docker containers (no network, only the project visible)? [y/N]: ",
    );
    if (yes(answer, false)) {
      const image = (await io.ask(`Image [${defaultSandbox.image}]: `)).trim();
      sandbox = { mode: 'docker', image: image || defaultSandbox.image };
    }
  }

  const file = globalConfigPath(loaded.home);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new AnvilError(`Could not read ${file}: ${errorMessage(error)}`);
    }
    text = `# ${BRAND.name} global configuration. See docs/configuration.md for all options.\n`;
  }
  text = setTomlTable(text, 'model', { provider: model.provider, name: model.name });
  if (sandbox) text = setTomlTable(text, 'sandbox', sandbox);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);

  io.info(`Saved to ${file}: ${model.name} via ${model.provider}${sandbox ? ', sandbox on' : ''}.`);
  io.info(
    `Next: run \`${BRAND.bin}\` in a project folder. \`${BRAND.bin} doctor\` checks the setup.`,
  );
  return 0;
}
