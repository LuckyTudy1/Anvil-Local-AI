import { stat } from 'node:fs/promises';
import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { plural, resolvePath } from './util/paths.js';
import { walk } from './util/walk.js';

const MAX_ENTRIES = 400;

export const listDirTool = defineTool({
  name: 'list_dir',
  description:
    'List the files and folders in a directory as a tree. Ignores files in .gitignore and folders like node_modules. Use this first to understand a project.',
  input: z.object({
    path: z.string().default('.').describe('Directory relative to the project root'),
    depth: z.int().min(1).max(5).default(2).describe('How many levels deep to list'),
  }),
  kind: 'read',
  tier: 'core',
  example: { path: '.', depth: '2' },
  argAliases: {
    dir: 'path',
    directory: 'path',
    folder: 'path',
    max_depth: 'depth',
    recursive_depth: 'depth',
  },
  nameAliases: ['list_files', 'ls', 'list_directory'],
  async prepare(input, ctx) {
    const resolved = await resolvePath(ctx, input.path, 'read');
    if (!resolved.ok) return resolved.error;
    const { abs, rel } = resolved;
    return {
      preview: { title: `List ${rel}` },
      writes: false,
      async run() {
        try {
          if (!(await stat(abs)).isDirectory())
            return toolError(`${rel} is a file, not a directory. Use read_file.`);
        } catch {
          return toolError(`${rel} does not exist.`);
        }
        const lines: string[] = [];
        let files = 0;
        let dirs = 0;
        let truncated = false;
        for await (const entry of walk({
          root: ctx.root,
          start: abs,
          maxDepth: input.depth,
          signal: ctx.signal,
        })) {
          if (lines.length >= MAX_ENTRIES) {
            truncated = true;
            break;
          }
          const name = entry.rel.slice(entry.rel.lastIndexOf('/') + 1);
          lines.push(`${'  '.repeat(entry.depth - 1)}${name}${entry.isDir ? '/' : ''}`);
          if (entry.isDir) dirs++;
          else files++;
        }
        if (lines.length === 0)
          return { content: `${rel} is empty (or everything in it is ignored).`, summary: 'empty' };
        const header = rel === '.' ? '' : `${rel}/\n`;
        const note = truncated
          ? `\n[Stopped after ${MAX_ENTRIES} entries. List a subfolder or use glob to narrow down.]`
          : '';
        return {
          content: `${header}${lines.join('\n')}${note}`,
          summary: `${plural(files, 'file')}, ${plural(dirs, 'folder')}`,
        };
      },
    };
  },
});
