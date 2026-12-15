import { readFile, stat } from 'node:fs/promises';
import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { plural, resolvePath } from './util/paths.js';
import { isBinary } from './util/text.js';

const MAX_BYTES = 2 * 1024 * 1024;

export const readFileTool = defineTool({
  name: 'read_file',
  description:
    'Read a text file. Shows each line with its line number. Long files are shown in parts: use start_line and end_line to read more. Do not copy the line numbers into edits.',
  input: z.object({
    path: z.string().describe('File path relative to the project root'),
    start_line: z.int().min(1).optional().describe('First line to show (1-based)'),
    end_line: z.int().min(1).optional().describe('Last line to show'),
  }),
  kind: 'read',
  tier: 'core',
  example: { path: 'src/index.ts' },
  argAliases: {
    file_path: 'path',
    filepath: 'path',
    file: 'path',
    filename: 'path',
    start: 'start_line',
    end: 'end_line',
    offset: 'start_line',
  },
  nameAliases: ['view_file', 'open_file', 'cat'],
  async prepare(input, ctx) {
    const resolved = await resolvePath(ctx, input.path, 'read');
    if (!resolved.ok) return resolved.error;
    const { abs, rel } = resolved;
    return {
      preview: { title: `Read ${rel}` },
      writes: false,
      async run() {
        let info;
        try {
          info = await stat(abs);
        } catch {
          return toolError(`${rel} does not exist. Use list_dir or glob to find the right path.`);
        }
        if (info.isDirectory())
          return toolError(`${rel} is a directory. Use list_dir to see its contents.`);
        if (info.size > MAX_BYTES) {
          return toolError(
            `${rel} is ${Math.round(info.size / 1024)} KB, too large to read. Use grep to find the part you need.`,
          );
        }
        const buffer = await readFile(abs);
        if (isBinary(buffer))
          return { content: `${rel} is a binary file (${info.size} bytes).`, summary: 'binary' };

        const lines = buffer.toString('utf8').replace(/\r\n/g, '\n').split('\n');
        if (lines.length > 1 && lines.at(-1) === '') lines.pop();
        const total = lines.length;
        const window = Math.max(50, Math.floor(ctx.resultBudgetChars / 60));
        const start = Math.min(input.start_line ?? 1, Math.max(total, 1));
        const end = Math.min(input.end_line ?? start + window - 1, total, start + window * 2 - 1);
        if (input.start_line !== undefined && input.start_line > total) {
          return toolError(`${rel} has only ${plural(total, 'line')}.`);
        }
        ctx.session.filesRead.add(rel);
        if (total === 0) return { content: `${rel} is empty.`, summary: 'empty' };

        const width = String(end).length;
        const body = lines
          .slice(start - 1, end)
          .map((line, i) => `${String(start + i).padStart(width)}\t${line}`)
          .join('\n');
        const partial = start > 1 || end < total;
        const note = partial
          ? `\n[Showing lines ${start}-${end} of ${total}.${end < total ? ` Use start_line=${end + 1} to read more.` : ''}]`
          : '';
        return {
          content: `${body}${note}`,
          summary: partial ? `lines ${start}-${end} of ${total}` : plural(total, 'line'),
        };
      },
    };
  },
});
