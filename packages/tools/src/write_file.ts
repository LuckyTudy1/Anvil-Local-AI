import { readFile } from 'node:fs/promises';
import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { diffStat, fileDiff } from './util/diff.js';
import { resolvePath } from './util/paths.js';
import { postEditWarnings } from './edit/checks.js';
import { detectEol, findElision, fromLf, toLf, writeFileAtomic } from './util/text.js';

export const writeFileTool = defineTool({
  name: 'write_file',
  description:
    'Create a new file, or replace the whole content of a file you have already read. Write the complete file content. For small changes to an existing file, use edit_file instead.',
  input: z.object({
    path: z
      .string()
      .describe('File path relative to the project root; folders are created as needed'),
    content: z.string().describe('The complete file content'),
  }),
  kind: 'write',
  tier: 'core',
  example: {
    path: 'src/utils/slugify.ts',
    content:
      'export function slugify(text: string): string {\n  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-");\n}',
  },
  rawParams: ['content'],
  argAliases: {
    file_path: 'path',
    filepath: 'path',
    file: 'path',
    filename: 'path',
    text: 'content',
    contents: 'content',
    code: 'content',
    data: 'content',
    body: 'content',
  },
  nameAliases: ['write_to_file', 'create_file', 'write', 'save_file'],
  async prepare(input, ctx) {
    const resolved = await resolvePath(ctx, input.path, 'write');
    if (!resolved.ok) return resolved.error;
    const { abs, rel } = resolved;

    let existing: string | undefined;
    try {
      existing = await readFile(abs, 'utf8');
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EISDIR') return toolError(`${rel} is a directory.`);
      existing = undefined;
    }
    if (existing !== undefined && !ctx.session.filesRead.has(rel)) {
      return toolError(
        `${rel} already exists and you have not read it. Read it first with read_file, then use edit_file for changes (or write_file to replace it completely).`,
      );
    }
    const eol = existing !== undefined ? detectEol(existing) : '\n';
    let content = toLf(input.content);
    if (content.length > 0 && !content.endsWith('\n')) content += '\n';
    const before = existing === undefined ? undefined : toLf(existing);

    const elision = findElision(content, before ?? '');
    if (elision !== undefined && before !== undefined) {
      return toolError(
        `The content contains the placeholder "${elision}". write_file replaces the whole file, so that would delete code. Write the complete file, or use edit_file to change only part of it.`,
      );
    }
    if (before === content)
      return { content: `${rel} already has exactly this content.`, summary: 'unchanged' };

    const diff = fileDiff(rel, before, content);
    return {
      preview: {
        title: `${before === undefined ? 'Create' : 'Overwrite'} ${rel}`,
        diffs: [diff],
        reason: before === undefined ? 'creates a file' : 'replaces a file',
      },
      writes: true,
      async run() {
        await writeFileAtomic(abs, fromLf(content, eol));
        ctx.session.filesRead.add(rel);
        const warnings = await postEditWarnings(ctx, rel, before, content);
        return {
          content: [
            `${before === undefined ? 'Created' : 'Rewrote'} ${rel} (${diffStat(diff)}).`,
            ...warnings,
          ].join('\n'),
          summary: diffStat(diff),
          diffs: [diff],
        };
      },
    };
  },
});
