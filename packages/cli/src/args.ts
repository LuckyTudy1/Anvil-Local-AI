import { parseArgs } from 'node:util';
import { AnvilError, BRAND } from '@anvil/core';

export type Command = 'chat' | 'models' | 'doctor' | 'trust' | 'help' | 'version';

export interface CliArgs {
  command: Command;
  model?: string;
  provider?: string;
  cwd: string;
}

export const HELP = `${BRAND.name}: a local-first coding agent

Usage:
  ${BRAND.bin} [options]            start an interactive session in the current directory
  ${BRAND.bin} models               list models on configured and detected servers
  ${BRAND.bin} doctor               show config, detected servers and the resolved model profile
  ${BRAND.bin} trust                trust this project's .anvil/config.toml (see docs/configuration.md)

Options:
  -m, --model <name>       model to use, e.g. qwen2.5-coder:14b
      --provider <id>      provider entry from config, e.g. ollama, lmstudio, llamacpp
  -C, --cwd <dir>          project directory (default: current directory)
  -h, --help               show this help
  -v, --version            show the version
`;

const COMMANDS = new Set<Command>(['models', 'doctor', 'trust']);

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
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    throw new AnvilError((error as Error).message, { hint: `Run \`${BRAND.bin} --help\`.` });
  }
  const { values, positionals } = parsed;
  let command: Command = 'chat';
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
  return {
    command,
    cwd: values.cwd ?? process.cwd(),
    ...(values.model !== undefined ? { model: values.model } : {}),
    ...(values.provider !== undefined ? { provider: values.provider } : {}),
  };
}
