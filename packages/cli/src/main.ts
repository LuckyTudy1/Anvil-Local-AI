import { fstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { text } from 'node:stream/consumers';
import { AnvilError, BRAND, loadConfig, type LoadedConfig } from '@anvil/core';
import { HELP, parseCliArgs, type CliArgs } from './args.js';
import { plainApprover, runAgentPlain, NO_USER_ANSWER } from './commands/agent-plain.js';
import { runChat } from './commands/chat.js';
import { runDoctor, runModels, runTrust } from './commands/info.js';
import { runTui } from './commands/tui.js';
import { createLineReader } from './lines.js';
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
      case 'agent':
        return await runAgent(args, loaded, cwd);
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

async function runAgent(args: CliArgs, loaded: LoadedConfig, cwd: string): Promise<number> {
  const interactive = args.print === undefined && process.stdin.isTTY && process.stdout.isTTY;
  const info = (line: string) => err(fmt.errDim(line));
  const tracer = args.trace !== undefined ? new Tracer(resolve(args.trace)) : undefined;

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
    await runTui(choice, loaded, cwd, tracer);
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
  });
  info(`${choice.model} via ${choice.providerId}${args.yes ? ' · auto-approving actions' : ''}`);
  return await runAgentPlain(session, task, {
    autoApprove: args.yes,
    showReasoning: loaded.config.ui.show_reasoning,
    ...(tracer ? { tracer } : {}),
  });
}
