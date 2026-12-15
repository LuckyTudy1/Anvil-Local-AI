import { fstatSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { text } from 'node:stream/consumers';
import {
  AnvilError,
  BRAND,
  loadConfig,
  Sandbox,
  SessionStore,
  type LoadedConfig,
  type SavedSession,
} from '@anvil/core';
import { buildRepoMap, RepoIndex } from '@anvil/index';
import { HELP, parseCliArgs, type CliArgs } from './args.js';
import { plainApprover, runAgentPlain, NO_USER_ANSWER } from './commands/agent-plain.js';
import { runChat } from './commands/chat.js';
import { runDoctor, runModels, runTrust } from './commands/info.js';
import { runTui } from './commands/tui.js';
import { runSetupWizard } from './commands/wizard.js';
import { createLineReader } from './lines.js';
import { SessionRecorder } from './history.js';
import { createAgentSession } from './session.js';
import { resolveModelChoice } from './setup.js';
import { Tracer } from './trace.js';
import { err, fmt, out } from './term.js';
import { VERSION } from './version.js';

/** CLI entry point. Returns the process exit code. */
export async function main(argv: string[]): Promise<number> {
  try {
    const args = parseCliArgs(argv);
    if (args.command === 'help') {
      out(HELP);
      return 0;
    }
    if (args.command === 'version') {
      out(`${BRAND.bin} ${VERSION}`);
      return 0;
    }

    const cwd = resolve(args.cwd);
    const loaded = await loadConfig({
      projectRoot: cwd,
      overrides: {
        ...(args.model !== undefined ? { model: args.model } : {}),
        ...(args.provider !== undefined ? { provider: args.provider } : {}),
      },
    });
    for (const warning of loaded.warnings) err(fmt.errYellow(`warning: ${warning}`));

    switch (args.command) {
      case 'models':
        return await runModels(loaded);
      case 'doctor':
        return await runDoctor(loaded, cwd);
      case 'trust':
        return await runTrust(loaded, cwd);
      case 'setup': {
        const input = createLineReader();
        if (!input.interactive) {
          input.close();
          throw new AnvilError('`setup` asks questions, so it needs a terminal.', {
            hint: 'Or edit ~/.anvil/config.toml yourself; see docs/configuration.md.',
          });
        }
        try {
          return await runSetupWizard(loaded, {
            ask: async (q) => (await input.next(q)) ?? '',
            info: (line) => out(line),
          });
        } finally {
          input.close();
        }
      }
      case 'agent':
        return await runAgent(args, loaded, cwd);
      case 'sessions':
        return await runSessions(loaded, cwd);
      case 'map':
        return await runMap(args, cwd);
      case 'chat': {
        const input = createLineReader();
        try {
          const choice = await resolveModelChoice(loaded, {
            ...(input.interactive ? { ask: async (q: string) => (await input.next(q)) ?? '' } : {}),
            info: (line) => err(fmt.errDim(line)),
          });
          await runChat(choice, input, { cwd, showReasoning: loaded.config.ui.show_reasoning });
        } finally {
          input.close();
        }
        return 0;
      }
    }
  } catch (error) {
    if (error instanceof AnvilError) {
      err(fmt.errRed(`error: ${error.message}`));
      if (error.hint) err(error.hint);
      return 1;
    }
    throw error;
  }
}

/** Piped or redirected stdin (not a terminal, not /dev/null or a socket). */
function stdinHasData(): boolean {
  if (process.stdin.isTTY) return false;
  try {
    const stat = fstatSync(0);
    return stat.isFIFO() || stat.isFile();
  } catch {
    return false;
  }
}

function sessionsPath(loaded: LoadedConfig): string {
  return join(loaded.home, 'sessions.db');
}

function projectKey(cwd: string): string {
  try {
    return realpathSync(cwd);
  } catch {
    return cwd;
  }
}

function age(date: Date): string {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

/** Print the repo map, as the agent's system prompt would hold it. */
async function runMap(args: CliArgs, cwd: string): Promise<number> {
  const sandbox = await Sandbox.create(cwd);
  const index = new RepoIndex(sandbox.root);
  const started = Date.now();
  await index.refresh();
  // Focus words that look like paths centre the ranking on files; others boost symbols.
  const focusFiles = args.rest.filter((word) => /[/\\]|\.\w+$/.test(word));
  const focusIdentifiers = args.rest.filter((word) => !focusFiles.includes(word));
  const text = buildRepoMap(index, {
    maxTokens: args.tokens ?? 2048,
    focusFiles,
    focusIdentifiers,
  });
  if (!text) {
    err(fmt.errDim('No supported source files found.'));
    return 1;
  }
  out(text);
  err(
    fmt.errDim(
      `\n${index.size} source files indexed in ${Date.now() - started} ms; map is about ${Math.ceil(text.length / 3.5)} tokens.`,
    ),
  );
  return 0;
}

async function runSessions(loaded: LoadedConfig, cwd: string): Promise<number> {
  const store = await SessionStore.open(sessionsPath(loaded));
  try {
    const sessions = store.list(projectKey(cwd), 30);
    if (sessions.length === 0) {
      out(fmt.dim('No saved sessions for this project yet.'));
      return 0;
    }
    for (const s of sessions) {
      out(
        `${fmt.bold(s.id)}  ${fmt.dim(`${age(s.updatedAt).padEnd(8)} ${String(s.messageCount).padStart(4)} msgs  ${s.model}`)}  ${s.title}`,
      );
    }
    out(
      fmt.dim(
        `\nResume one with \`${BRAND.bin} -r <id>\`, or the latest with \`${BRAND.bin} -c\`.`,
      ),
    );
    return 0;
  } finally {
    store.close();
  }
}

/** Open the session store and find the session to resume, if any was asked for. */
async function openSessions(
  args: CliArgs,
  loaded: LoadedConfig,
  cwd: string,
): Promise<{ store?: SessionStore; resumed?: SavedSession }> {
  const wantResume = args.continue || args.resume !== undefined;
  if (!loaded.config.sessions.save && !wantResume) return {};
  const store = await SessionStore.open(sessionsPath(loaded));
  if (!wantResume) return { store };
  const summary = args.resume !== undefined ? undefined : store.latest(projectKey(cwd));
  const resumed = store.load(args.resume ?? summary?.id ?? '');
  if (!resumed) {
    store.close();
    throw new AnvilError(
      args.resume !== undefined
        ? `No saved session matches "${args.resume}".`
        : 'There is no saved session for this project yet.',
      { hint: `Run \`${BRAND.bin} sessions\` to list saved sessions.` },
    );
  }
  return { store, resumed };
}

async function runAgent(args: CliArgs, loaded: LoadedConfig, cwd: string): Promise<number> {
  const interactive = args.print === undefined && process.stdin.isTTY && process.stdout.isTTY;
  const info = (line: string) => err(fmt.errDim(line));
  const tracer = args.trace !== undefined ? new Tracer(resolve(args.trace)) : undefined;
  const { store, resumed } = await openSessions(args, loaded, cwd);
  try {
    return await runAgentWith(args, loaded, cwd, { info, tracer, store, resumed, interactive });
  } finally {
    store?.close();
  }
}

async function runAgentWith(
  args: CliArgs,
  loaded: LoadedConfig,
  cwd: string,
  ctx: {
    info: (line: string) => void;
    tracer: Tracer | undefined;
    store: SessionStore | undefined;
    resumed: SavedSession | undefined;
    interactive: boolean;
  },
): Promise<number> {
  const { info, tracer, store, resumed, interactive } = ctx;

  if (interactive) {
    const input = createLineReader();
    let choice;
    try {
      choice = await resolveModelChoice(loaded, {
        ask: async (q: string) => (await input.next(q)) ?? '',
        info,
      });
    } finally {
      input.close();
    }
    await runTui(choice, loaded, cwd, {
      ...(tracer ? { tracer } : {}),
      ...(store ? { store } : {}),
      ...(resumed ? { resumed } : {}),
      plan: args.plan,
    });
    return 0;
  }

  const piped = stdinHasData() ? (await text(process.stdin)).trim() : '';
  const task = [args.print?.trim(), piped].filter((part) => part).join('\n\n');
  if (task === '') {
    throw new AnvilError('No task given.', {
      hint: `Run \`${BRAND.bin}\` in a terminal for an interactive session, or pass a task with -p "...".`,
    });
  }
  const choice = await resolveModelChoice(loaded, { info });
  const session = await createAgentSession({
    choice,
    config: loaded.config,
    cwd,
    home: loaded.home,
    approver: plainApprover(args.yes, (line) => err(line)),
    askUser: () => Promise.resolve(NO_USER_ANSWER),
    progress: info,
  });
  for (const warning of session.warnings) err(fmt.errYellow(warning));
  if (resumed) SessionRecorder.resume(session.agent, resumed);
  if (args.plan) session.agent.mode = 'plan';
  const recorder =
    store && loaded.config.sessions.save
      ? new SessionRecorder(store, session.sandbox.root, choice.model, resumed)
      : undefined;
  info(
    `${choice.model} via ${choice.providerId}${args.yes ? ' · auto-approving actions' : ''}${loaded.config.sandbox.mode === 'docker' ? ` · commands in ${loaded.config.sandbox.image}` : ''}${resumed ? ` · continuing "${resumed.title}"` : ''}`,
  );
  try {
    return await runAgentPlain(session, task, {
      autoApprove: args.yes,
      showReasoning: loaded.config.ui.show_reasoning,
      ...(tracer ? { tracer } : {}),
    });
  } finally {
    recorder?.save(session.agent);
    await session.close();
  }
}
