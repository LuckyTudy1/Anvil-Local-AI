import type { ToolContext } from '@anvil/core';
import { duplicatedDefinitions } from './definitions.js';

/**
 * Warnings appended to a successful edit or write: problems the change itself
 * introduced, phrased so a small model fixes them on its next step instead of
 * finding out from a failing test run.
 */
export async function postEditWarnings(
  ctx: ToolContext,
  rel: string,
  before: string | undefined,
  after: string,
): Promise<string[]> {
  const warnings: string[] = [];
  const duplicated = duplicatedDefinitions(before ?? '', after);
  if (duplicated.length > 0) {
    const names = duplicated.join(', ');
    warnings.push(
      `Warning: ${names} ${duplicated.length === 1 ? 'is' : 'are'} now defined or imported twice in ${rel}, which is an error. You probably repeated existing code in <replace>; remove the extra copy.`,
    );
  }
  if (ctx.checkSyntax) {
    try {
      const problem = await ctx.checkSyntax(rel, after);
      // Blame the edit only if the file parsed cleanly before it.
      if (problem && (before === undefined || !(await ctx.checkSyntax(rel, before)))) {
        warnings.push(
          `Warning: ${rel} now has a syntax error at line ${problem.line}: ${problem.text}\nRead that part of the file and fix it before you continue.`,
        );
      }
    } catch {
      // A checker failure must never fail the edit itself.
    }
  }
  return warnings;
}
