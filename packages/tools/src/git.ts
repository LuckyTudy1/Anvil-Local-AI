import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { runShell } from './run_command.js';
import { truncateMiddle } from '@anvil/core';

function quote(arg: string): string {
  if (process.platform === 'win32') return `"${arg.replace(/"/g, '\\"')}"`;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/**
 * Structured git access for the project's own repository. A fixed set of
 * actions is easier for small models than free-form git command lines, and
 * each action maps to a command the shell classifier already understands, so
 * status/diff/log run freely and commit/branch ask first.
 */
export const gitTool = defineTool({
  name: 'git',
  description:
    'Use git in the project: status, diff (unstaged and staged changes), log (recent commits), commit (stage everything and commit with a message), or branch (create and switch to a new branch).',
  input: z.object({
    action: z.enum(['status', 'diff', 'log', 'commit', 'branch']),
    message: z.string().optional().describe('Commit message (for commit)'),
    name: z.string().optional().describe('Branch name (for branch)'),
  }),
  kind: 'exec',
  tier: 'extended',
  example: { action: 'status' },
  argAliases: { command: 'action', subcommand: 'action', msg: 'message', branch: 'name' },
  async prepare(input, ctx) {
    let command: string;
    switch (input.action) {
      case 'status':
        command = 'git status --short --branch';
        break;
      case 'diff':
        command = 'git diff HEAD --stat --patch';
        break;
      case 'log':
        command = 'git log --oneline -20';
        break;
      case 'commit':
        if (!input.message?.trim()) return toolError('commit needs a message.');
        command = `git add -A && git commit -m ${quote(input.message.trim())}`;
        break;
      case 'branch':
        if (!input.name || !/^[\w./-]+$/.test(input.name))
          return toolError('branch needs a name made of letters, digits, "-", "_", "/" or ".".');
        command = `git switch -c ${input.name}`;
        break;
    }
    return {
      preview: { title: `git ${input.action}`, command },
      permissionKey: `git:${input.action}`,
      writes: input.action === 'commit' || input.action === 'branch',
      async run() {
        const result = await runShell(command, {
          cwd: ctx.root,
          timeoutMs: 60_000,
          signal: ctx.signal,
        });
        const output = truncateMiddle(result.output.trim(), ctx.resultBudgetChars);
        return {
          content: output.length > 0 ? output : '(no output)',
          isError: result.exitCode !== 0,
          summary: `exit ${result.exitCode}`,
        };
      },
    };
  },
});
