import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, type LoadedConfig } from '@anvil/core';
import type { DetectedServer } from '@anvil/providers';
import { describe, expect, it } from 'vitest';
import {
  ollamaPull,
  recommendLocalModel,
  runSetupWizard,
  setTomlTable,
  type WizardDeps,
} from '../src/commands/wizard.js';

const GB = 1024 ** 3;

describe('recommendLocalModel', () => {
  it('scales with memory', () => {
    expect(recommendLocalModel(8 * GB).model).toBe('qwen2.5-coder:3b');
    expect(recommendLocalModel(16 * GB).model).toBe('qwen2.5-coder:7b');
    expect(recommendLocalModel(32 * GB).model).toBe('qwen3-coder:30b');
  });
});

describe('setTomlTable', () => {
  it('appends a missing table', () => {
    expect(setTomlTable('# hi\n', 'model', { name: 'x' })).toBe('# hi\n\n[model]\nname = "x"\n');
    expect(setTomlTable('', 'model', { name: 'x' })).toBe('[model]\nname = "x"\n');
  });

  it('replaces keys in place and keeps comments, other keys and tables', () => {
    const text = [
      '[model] # mine',
      '# the usual one',
      'name = "old"',
      'temperature_note = 1',
      '',
      '[sandbox]',
      'network = true',
      '',
    ].join('\n');
    expect(setTomlTable(text, 'model', { provider: 'ollama', name: 'new' })).toBe(
      [
        '[model] # mine',
        '# the usual one',
        'name = "new"',
        'temperature_note = 1',
        'provider = "ollama"',
        '',
        '[sandbox]',
        'network = true',
        '',
      ].join('\n'),
    );
    expect(setTomlTable(text, 'sandbox', { mode: 'docker' })).toContain(
      '[sandbox]\nnetwork = true\nmode = "docker"\n',
    );
  });
});

async function setup(): Promise<{ loaded: LoadedConfig; file: string }> {
  const base = await mkdtemp(join(tmpdir(), 'anvil-wizard-'));
  const loaded = await loadConfig({ projectRoot: base, home: join(base, 'home'), env: {} });
  return { loaded, file: join(base, 'home', 'config.toml') };
}

function scripted(answers: string[]) {
  const lines: string[] = [];
  const asked: string[] = [];
  return {
    lines,
    asked,
    io: {
      ask: (q: string) => {
        asked.push(q);
        return Promise.resolve(answers.shift() ?? '');
      },
      info: (line: string) => lines.push(line),
    },
  };
}

function deps(servers: DetectedServer[], overrides: Partial<WizardDeps> = {}): WizardDeps {
  return {
    totalMemBytes: 16 * GB,
    detect: () => Promise.resolve(servers),
    dockerReady: () => Promise.resolve(false),
    pull: () => Promise.reject(new Error('no pull expected')),
    env: {},
    ...overrides,
  };
}

const llamacpp: DetectedServer = {
  providerId: 'llamacpp',
  baseUrl: 'http://127.0.0.1:8080/v1',
  models: [{ id: 'nomic-embed-text' }, { id: 'qwen2.5-coder-7b-instruct' }],
};

describe('runSetupWizard', () => {
  it('saves a detected local model and the sandbox', async () => {
    const { loaded, file } = await setup();
    const { io, lines } = scripted(['', 'y', '']);
    const code = await runSetupWizard(
      loaded,
      io,
      deps([llamacpp], { dockerReady: async () => true }),
    );
    expect(code).toBe(0);
    const text = await readFile(file, 'utf8');
    expect(text).toContain('[model]\nprovider = "llamacpp"\nname = "qwen2.5-coder-7b-instruct"\n');
    expect(text).toContain('[sandbox]\nmode = "docker"\nimage = "node:22-bookworm"\n');
    expect(lines.join('\n')).not.toContain('nomic-embed-text (');
  });

  it('keeps the rest of an existing config', async () => {
    const { loaded, file } = await setup();
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, '# my settings\n[agent]\nmax_steps = 12\n\n[model]\nname = "old"\n');
    await runSetupWizard(loaded, scripted(['1']).io, deps([llamacpp]));
    expect(await readFile(file, 'utf8')).toBe(
      '# my settings\n[agent]\nmax_steps = 12\n\n[model]\nname = "qwen2.5-coder-7b-instruct"\nprovider = "llamacpp"\n',
    );
  });

  it('offers to download the suggested model when Ollama has none', async () => {
    const { loaded, file } = await setup();
    const pulled: string[] = [];
    const ollama: DetectedServer = {
      providerId: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      models: [],
    };
    const code = await runSetupWizard(
      loaded,
      scripted(['']).io,
      deps([ollama], {
        pull: async (_url, model) => {
          pulled.push(model);
        },
      }),
    );
    expect(code).toBe(0);
    expect(pulled).toEqual(['qwen2.5-coder:7b']);
    expect(await readFile(file, 'utf8')).toContain('name = "qwen2.5-coder:7b"');
  });

  it('sets up a hosted provider when no server runs, and says what key it needs', async () => {
    const { loaded, file } = await setup();
    const hosted = Object.entries(loaded.config.providers).filter(
      ([, c]) => !c.base_url.includes('127.0.0.1') && !c.base_url.includes('localhost'),
    );
    const openai = hosted.findIndex(([id]) => id === 'openai') + 1;
    const { io, lines } = scripted(['y', String(openai), 'my-model']);
    expect(await runSetupWizard(loaded, io, deps([]))).toBe(0);
    expect(await readFile(file, 'utf8')).toContain('provider = "openai"\nname = "my-model"');
    expect(lines.join('\n')).toContain('set OPENAI_API_KEY');
  });

  it('changes nothing when the user declines everything', async () => {
    const { loaded, file } = await setup();
    expect(await runSetupWizard(loaded, scripted(['n']).io, deps([]))).toBe(1);
    await expect(readFile(file, 'utf8')).rejects.toThrow();
  });
});

describe('ollamaPull', () => {
  it('reports stages and errors from the NDJSON stream', async () => {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      const events = [
        { status: 'pulling manifest' },
        { status: 'pulling abc', total: 100, completed: 0 },
        { status: 'pulling abc', total: 100, completed: 55 },
        { status: 'pulling abc', total: 100, completed: 57 },
        { status: 'success' },
      ];
      res.end(events.map((e) => JSON.stringify(e)).join('\n') + '\n');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const lines: string[] = [];
    try {
      await ollamaPull(url, 'm', (line) => lines.push(line));
    } finally {
      server.close();
    }
    expect(lines).toEqual([
      '  pulling manifest',
      '  pulling abc 0%',
      '  pulling abc 50%',
      '  success',
    ]);
  });
});
