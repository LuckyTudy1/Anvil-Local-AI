import { resolve } from 'node:path';
import { AnvilError, BRAND, loadConfig } from '@anvil/core';
import { HELP, parseCliArgs } from './args.js';
import { runChat } from './commands/chat.js';
import { runDoctor, runModels, runTrust } from './commands/info.js';
import { createLineReader } from './lines.js';
import { resolveModelChoice } from './setup.js';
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
