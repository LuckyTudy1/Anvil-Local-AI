import { parseArgs } from 'node:util';
import { AnvilError, BRAND } from '@anvil/core';

export type Command =
  | 'agent'
  | 'chat'
  | 'sessions'
  | 'map'
  | 'models'
  | 'doctor'
  | 'setup'
  | 'trust'
  | 'help'
  | 'version';

export interface CliArgs {
  command: Command;
  model?: string;
  provider?: string;
  cwd: string;
  /** Non-interactive task (-p). */
  print?: string;
  /** Approve every action that would otherwise ask (non-interactive runs). */
  yes: boolean;
  /** Write a JSONL trace of agent events to this file. */
  trace?: string;
  /** Continue the most recent session in this project. */
  continue: boolean;
  /** Resume a saved session by id (or unique prefix). */
  resume?: string;
  /** Start in plan mode: investigate and propose, change nothing. */
  plan: boolean;
  /** Token budget for `anvil map`. */
  tokens?: number;
  /** Positional arguments after the command (focus names for `anvil map`). */
  rest: string[];
}

export const HELP = `${BRAND.name}: a local-first coding agent

Usage:
  ${BRAND.bin} [options]            start an interactive agent session in the current directory
  ${BRAND.bin} -p "task" [--yes]    run one task without the UI; the answer goes to stdout
  ${BRAND.bin} -c                   continue the most recent session in this project
  ${BRAND.bin} sessions             list saved sessions for this project (resume with -r <id>)
  ${BRAND.bin} map [names...]       print the repo map the model sees, optionally focused on files or symbols
  ${BRAND.bin} chat                 plain chat with the model, no tools
  ${BRAND.bin} models               list models on configured and detected servers
  ${BRAND.bin} setup                choose a model (local or hosted) and the sandbox; writes ~/.anvil/config.toml
  ${BRAND.bin} doctor               show config, detected servers and the resolved model profile
  ${BRAND.bin} trust                trust this project's .anvil/config.toml (see docs/configuration.md)

Options:
  -m, --model <name>       model to use, e.g. qwen2.5-coder:14b
      --provider <id>      provider entry from config: ollama, lmstudio, llamacpp, or a hosted
                           one (anthropic, openai, openrouter, groq, deepseek)
  -C, --cwd <dir>          project directory (default: current directory)
  -p, --print <task>       run a single task non-interactively (piped stdin is appended)
  -y, --yes                approve actions that would ask (non-interactive runs only)
      --plan               plan mode: investigate and propose a plan without changing anything
  -c, --continue           continue the most recent session in this project
  -r, --resume <id>        resume a saved session (see \`${BRAND.bin} sessions\`)
      --trace <file>       append a JSONL log of every agent event (for debugging and evals)
      --tokens <n>         token budget for \`${BRAND.bin} map\` (default 2048)
  -h, --help               show this help
  -v, --version            show the version

In a session: type a task and press Enter. Esc interrupts, /undo reverts the
last turn's file changes, /help lists commands.
`;

const COMMANDS = new Set<Command>([
  'chat',
  'sessions',
  'map',
  'models',
  'doctor',
  'setup',
  'trust',
]);

export function parseCliArgs(argv: string[]): CliArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        model: { type: 'string', short: 'm' },
        provider: { type: 'string' },
        cwd: { type: 'string', short: 'C' },
        print: { type: 'string', short: 'p' },
        yes: { type: 'boolean', short: 'y' },
        trace: { type: 'string' },
        tokens: { type: 'string' },
        plan: { type: 'boolean' },
        continue: { type: 'boolean', short: 'c' },
        resume: { type: 'string', short: 'r' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    throw new AnvilError((error as Error).message, { hint: `Run \`${BRAND.bin} --help\`.` });
  }
  const { values, positionals } = parsed;
  let command: Command = 'agent';
  if (values.help) command = 'help';
  else if (values.version) command = 'version';
  else if (positionals.length > 0) {
    const first = positionals[0] as Command;
    if (!COMMANDS.has(first)) {
      throw new AnvilError(`Unknown command "${positionals[0]}".`, {
        hint: `Run \`${BRAND.bin} --help\`.`,
      });
    }
    command = first;
  }
  let tokens: number | undefined;
  if (values.tokens !== undefined) {
    tokens = Number(values.tokens);
    if (!Number.isInteger(tokens) || tokens < 1) {
      throw new AnvilError(`--tokens must be a positive whole number, not "${values.tokens}".`);
    }
  }
  return {
    command,
    cwd: values.cwd ?? process.cwd(),
    yes: values.yes ?? false,
    ...(values.print !== undefined ? { print: values.print } : {}),
    ...(values.trace !== undefined ? { trace: values.trace } : {}),
    ...(values.resume !== undefined ? { resume: values.resume } : {}),
    continue: values.continue ?? false,
    plan: values.plan ?? false,
    ...(tokens !== undefined ? { tokens } : {}),
    rest: command === 'agent' ? positionals : positionals.slice(1),
    ...(values.model !== undefined ? { model: values.model } : {}),
    ...(values.provider !== undefined ? { provider: values.provider } : {}),
  };
}
