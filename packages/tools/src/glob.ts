import { defineTool } from '@anvil/core';
import picomatch from 'picomatch';
import { z } from 'zod';
import { plural } from './util/paths.js';
import { walk } from './util/walk.js';

const MAX_RESULTS = 200;

export const globTool = defineTool({
  name: 'glob',
  description:
    'Find files whose path matches a glob pattern, such as "**/*.ts" or "src/**/test_*.py". Returns matching file paths.',
  input: z.object({
    pattern: z.string().min(1).describe('Glob pattern relative to the project root'),
  }),
  kind: 'read',
  tier: 'core',
  example: { pattern: 'src/**/*.ts' },
  argAliases: { glob: 'pattern', query: 'pattern', path: 'pattern' },
  nameAliases: ['find_files', 'search_files_by_name'],
  async prepare(input, ctx) {
    // A bare "*.ts" means "anywhere", which is what models intend.
    const pattern = input.pattern.replace(/^\.\//, '');
    const effective = pattern.includes('/') ? pattern : `**/${pattern}`;
    const isMatch = picomatch(effective, { dot: true });
    return {
      preview: { title: `Find files matching ${pattern}` },
      writes: false,
      async run() {
        const matches: string[] = [];
        let truncated = false;
        for await (const entry of walk({ root: ctx.root, start: ctx.root, signal: ctx.signal })) {
          if (entry.isDir || !isMatch(entry.rel)) continue;
          if (matches.length >= MAX_RESULTS) {
            truncated = true;
            break;
          }
          matches.push(entry.rel);
        }
        if (matches.length === 0)
          return { content: `No files match ${pattern}.`, summary: 'no matches' };
        const note = truncated
          ? `\n[Stopped after ${MAX_RESULTS} files. Use a more specific pattern.]`
          : '';
        return { content: matches.join('\n') + note, summary: plural(matches.length, 'file') };
      },
    };
  },
});
