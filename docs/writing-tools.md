# Writing tools

A tool is something the model can call: read a file, run a command, search the web. This guide covers what a tool must provide, how approvals and checkpoints work, and how to write descriptions that a 7B model can use correctly.

The built-in tools in `packages/tools/src/` are working examples. `glob.ts` is the smallest read-only tool and `edit_file.ts` is a complete write tool.

## The shape of a tool

```ts
import { readFile } from 'node:fs/promises';
import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';

export const wordCountTool = defineTool({
  name: 'word_count',
  description:
    'Count the words in a text file. Use it to check the length of docs. Counts whitespace-separated words, not tokens.',
  input: z.object({
    path: z.string().describe('File path relative to the project root'),
  }),
  kind: 'read', // read | write | exec | network | meta
  tier: 'core', // core: every model; extended: medium/large models only
  example: { path: 'README.md' },
  argAliases: { file: 'path', filename: 'path' },
  async prepare(input, ctx) {
    const abs = await ctx.sandbox.resolve(input.path, 'read'); // throws outside the project
    const text = await readFile(abs, 'utf8').catch(() => undefined);
    if (text === undefined) return toolError(`${input.path} does not exist.`);
    const words = text.split(/\s+/).filter(Boolean).length;
    return { content: `${input.path}: ${words} words`, summary: `${words} words` };
  },
});
```

To ship it without changing Anvil, put it in a plugin: see [Extending Anvil](extending.md#plugins). To make it built in, add it to the list that `builtinTools()` returns in `packages/tools/src/index.ts`.

## Two phases: prepare, then run

`prepare(input, ctx)` returns one of two things.

**A `ToolResult` (`{ content, isError?, summary?, diffs? }`).** The work is done, which suits read-only tools and validation errors. Nothing needs approval.

**A `ToolAction` (`{ preview, writes, permissionKey?, run }`).** Use this for anything with side effects. The agent then:

1. Asks the permission policy (config, the session's "always" answers, the shell classifier) whether to allow, deny or ask.
2. If the policy says ask, shows `preview` to the user: a title, plus diffs or the exact command.
3. If `writes` is true, takes a checkpoint first. There is one per turn, so `/undo` can revert the turn.
4. Calls `run()` and sends its `ToolResult` to the model.

Compute the change in `prepare` and apply it in `run`. `edit_file`, for example, finds the match and builds the diff in `prepare`. The user approves the exact diff that will be written, and a failed match never reaches the approval prompt.

`permissionKey` controls what "a: yes, don't ask again" covers. It defaults to the tool name. `run_command` uses `run_command:<program> <subcommand>`, so allowing `npm test` does not also allow `npm publish`.

## The context

| Field                                      | Use                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `sandbox.resolve(path, 'read' \| 'write')` | Always resolve paths through it. It rejects paths outside the project, symlink escapes, and writes into `.git` and `.anvil`.          |
| `sandbox.relative(abs)`                    | A project-relative, forward-slash path for messages.                                                                                  |
| `session.filesRead`                        | Project-relative paths the model has read this session. Write tools use it to refuse overwriting a file the model has not seen.       |
| `signal`                                   | Aborted when the user presses Esc. Pass it to child processes and fetches.                                                            |
| `onOutput(chunk)`                          | Streams progress into the UI while `run()` works (used by `run_command`).                                                             |
| `resultBudgetChars`                        | Roughly how much text the model can afford from one result. Truncate to fit, and say how to get more (an offset, a narrower pattern). |
| `askUser(question)`                        | Asks the user and waits for the answer (used by `ask_user`).                                                                          |

## Results for small models

- **Say what happened in the first line.** "Edited src/app.ts (+3 -1)" beats a bare diff.
- **Make errors actionable.** Say what was wrong and what to do instead, for example: "No match for the search text. The closest lines in the file are: … Copy the search text exactly from read_file output." The model reads the error and nothing else.
- **Never return a huge result.** Use `truncateMiddle` from `@anvil/core` to keep the head and tail, and explain how to page.
- **`summary`** is what the collapsed UI shows ("12 files", "exit 1, 3.2s"). The model never sees it.
- **`diffs`** on a result are shown in the transcript and counted as file changes. The agent uses that count to notice a model claiming changes it never made (DESIGN.md §8).

## Descriptions and arguments

A 7B model reads every word of every tool description on every request, so:

- Write one or two plain sentences: what the tool does, when to use it, and the one mistake to avoid.
- Use argument names that models already expect, such as `path`, `content`, `pattern` and `command`. Add `argAliases` for the names they write anyway (`file_path`, `filename`, `cmd`).
- Use `nameAliases` for tool names models hallucinate (`str_replace_editor`, `bash`).
- List code-carrying arguments in `rawParams`. The text-protocol parser then leaves their whitespace alone (no trimming or JSON-unescaping).
- Always give an `example`. When the model's arguments fail validation, the error shows this example in the same syntax the model is asked to write.

## Testing

Tool tests live in `packages/tools/test/`. The `project()` helper creates a temporary project, and `call()` runs a tool through prepare and run the way the agent does:

```ts
const { ctx } = await project({ 'notes.md': 'one two three\n' });
const result = await call(wordCountTool, { path: 'notes.md' }, ctx);
expect(result.content).toBe('notes.md: 3 words');
```

To test how a tool behaves inside the agent loop, without a model, use `ScriptedProvider` from `@anvil/core` (see `packages/core/test/agent.test.ts`).
