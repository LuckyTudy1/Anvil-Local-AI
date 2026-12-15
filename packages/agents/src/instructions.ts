import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BRAND, truncateMiddle } from '@anvil/core';

/**
 * Project instructions: what the maintainers want every agent session to
 * know (build and test commands, layout, conventions). Anvil reads its own
 * ANVIL.md, or AGENTS.md (the cross-tool convention) when there is none, plus
 * personal instructions from ~/.anvil/ANVIL.md.
 */

export const PROJECT_INSTRUCTION_FILES = [BRAND.instructionsFile, 'AGENTS.md'];

/** Instructions share the context with everything else; keep them bounded. */
const MAX_CHARS = 12_000;

export interface LoadedInstructions {
  text: string;
  /** Files that were read, for the UI. */
  sources: string[];
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    const text = (await readFile(path, 'utf8')).trim();
    return text.length > 0 ? text : undefined;
  } catch {
    return undefined;
  }
}

export async function loadInstructions(
  projectRoot: string,
  home?: string,
): Promise<LoadedInstructions> {
  const parts: string[] = [];
  const sources: string[] = [];

  for (const name of PROJECT_INSTRUCTION_FILES) {
    const path = join(projectRoot, name);
    const text = await readOptional(path);
    if (text !== undefined) {
      parts.push(truncateMiddle(text, MAX_CHARS, `the rest of ${name} was cut to save context`));
      sources.push(path);
      break;
    }
  }
  if (home) {
    const path = join(home, BRAND.instructionsFile);
    const text = await readOptional(path);
    if (text !== undefined) {
      parts.push(`Personal preferences of this user:\n${truncateMiddle(text, MAX_CHARS / 3)}`);
      sources.push(path);
    }
  }
  return { text: parts.join('\n\n'), sources };
}
