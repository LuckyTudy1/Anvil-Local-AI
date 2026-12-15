import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { relative } from 'node:path';
import { defineTool } from '@anvil/core';
import picomatch from 'picomatch';
import { z } from 'zod';
import { plural, resolvePath } from './util/paths.js';
import { isBinary } from './util/text.js';
import { walk } from './util/walk.js';

const MAX_MATCHES = 100;
const MAX_LINE = 240;

let ripgrep: Promise<boolean> | undefined;

/** ripgrep is used when installed; the JS fallback gives the same results, slower. */
function hasRipgrep(): Promise<boolean> {
  ripgrep ??= new Promise((resolve) => {
    execFile('rg', ['--version'], (error) => resolve(!error));
  });
  return ripgrep;
}

interface Hit {
  file: string;
  line: number;
  text: string;
}

function compile(pattern: string, caseSensitive: boolean): { regex: RegExp; literal: boolean } {
  const flags = caseSensitive ? '' : 'i';
  try {
    return { regex: new RegExp(pattern, flags), literal: false };
  } catch {
    // Small models often pass "foo(" or "a[0]": search for it literally instead of failing.
    return {
      regex: new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags),
      literal: true,
    };
  }
}

async function grepWithRipgrep(
  root: string,
  target: string,
  pattern: string,
  literal: boolean,
  caseSensitive: boolean,
  glob: string | undefined,
  signal: AbortSignal,
): Promise<Hit[] | undefined> {
  const args = [
    '--line-number',
    '--no-heading',
    '--color=never',
    '--with-filename',
    `--max-columns=${MAX_LINE}`,
    '--max-columns-preview',
    '--max-count=20',
  ];
  if (!caseSensitive) args.push('--ignore-case');
  if (literal) args.push('--fixed-strings');
  for (const skip of ['node_modules', '.git', '.anvil']) args.push('--glob', `!${skip}`);
  if (glob) args.push('--glob', glob);
  // A relative target makes rg print project-relative paths.
  args.push('--regexp', pattern, '--', relative(root, target) || '.');
  return new Promise((resolve) => {
    execFile('rg', args, { cwd: root, signal, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      // Exit code 1 means "no matches"; 2 means an error (e.g. a regex rg rejects).
      const code = (error as { code?: unknown } | null)?.code;
      if (error && code !== 1) {
        resolve(undefined);
        return;
      }
      const hits: Hit[] = [];
      for (const line of stdout.split('\n')) {
        const m = /^(.*?):(\d+):(.*)$/.exec(line);
        if (m)
          hits.push({
            file: m[1]!.replace(/\\/g, '/').replace(/^\.\//, ''),
            line: Number(m[2]),
            text: m[3]!,
          });
      }
      resolve(hits);
    });
  });
}

async function grepWithJs(
  root: string,
  start: string,
  regex: RegExp,
  glob: string | undefined,
  signal: AbortSignal,
): Promise<Hit[]> {
  const isMatch = glob
    ? picomatch(glob.includes('/') ? glob : `**/${glob}`, { dot: true })
    : () => true;
  const hits: Hit[] = [];
  const consider = async (abs: string, rel: string) => {
    const buffer = await readFile(abs).catch(() => undefined);
    if (!buffer || buffer.length > 2 * 1024 * 1024 || isBinary(buffer)) return;
    const lines = buffer.toString('utf8').split('\n');
    let perFile = 0;
    for (let i = 0; i < lines.length && perFile < 20; i++) {
      if (regex.test(lines[i]!)) {
        hits.push({ file: rel, line: i + 1, text: lines[i]!.replace(/\r$/, '') });
        perFile++;
      }
    }
  };
  if ((await stat(start)).isFile()) {
    await consider(start, start.slice(root.length + 1).replace(/\\/g, '/'));
    return hits;
  }
  for await (const entry of walk({ root, start, signal })) {
    if (entry.isDir || !isMatch(entry.rel)) continue;
    await consider(entry.path, entry.rel);
    if (hits.length > MAX_MATCHES * 3) break;
  }
  return hits;
}

export const grepTool = defineTool({
  name: 'grep',
  description:
    'Search file contents for a regular expression (case-insensitive by default). Returns matching lines as path:line: text. Use it to find where something is defined or used.',
  input: z.object({
    pattern: z.string().min(1).describe('Regular expression or plain text to search for'),
    path: z.string().default('.').describe('File or directory to search in'),
    glob: z.string().optional().describe('Only search files matching this glob, e.g. "*.ts"'),
    case_sensitive: z.boolean().default(false),
  }),
  kind: 'read',
  tier: 'core',
  example: { pattern: 'function handleLogin', glob: '*.ts' },
  argAliases: {
    query: 'pattern',
    regex: 'pattern',
    search: 'pattern',
    text: 'pattern',
    include: 'glob',
    file_pattern: 'glob',
    dir: 'path',
    directory: 'path',
  },
  nameAliases: ['search', 'search_files', 'grep_search', 'ripgrep', 'rg'],
  async prepare(input, ctx) {
    const resolved = await resolvePath(ctx, input.path, 'read');
    if (!resolved.ok) return resolved.error;
    const { abs } = resolved;
    return {
      preview: { title: `Search for ${input.pattern}` },
      writes: false,
      async run() {
        const search = async (pattern: string, literal: boolean): Promise<Hit[]> => {
          const regex = literal
            ? compile(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), input.case_sensitive).regex
            : compile(pattern, input.case_sensitive).regex;
          let found: Hit[] | undefined;
          if (await hasRipgrep()) {
            found = await grepWithRipgrep(
              ctx.root,
              abs,
              pattern,
              literal,
              input.case_sensitive,
              input.glob,
              ctx.signal,
            );
          }
          found ??= await grepWithJs(ctx.root, abs, regex, input.glob, ctx.signal);
          return found.sort((a, b) =>
            a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1,
          );
        };
        let { literal } = compile(input.pattern, input.case_sensitive);
        let hits = await search(input.pattern, literal);
        // Models pass code such as "median(values) {" meaning it literally; as a
        // regex it matches nothing. Retry as plain text before giving up.
        let retried = false;
        if (hits.length === 0 && !literal && /[.*+?^${}()|[\]\\]/.test(input.pattern)) {
          hits = await search(input.pattern, true);
          literal = true;
          retried = hits.length > 0;
        }
        if (hits.length === 0) {
          const multiline = /\n|\\n/.test(input.pattern)
            ? ' grep matches one line at a time: search for a single line.'
            : '';
          return {
            content: `No matches for ${input.pattern}.${literal ? ' (Also searched as plain text.)' : ''}${multiline}`,
            summary: 'no matches',
          };
        }
        const shown = hits.slice(0, MAX_MATCHES);
        const files = new Set(hits.map((h) => h.file)).size;
        const body = shown
          .map(
            (h) =>
              `${h.file}:${h.line}: ${h.text.length > MAX_LINE ? `${h.text.slice(0, MAX_LINE)}…` : h.text}`,
          )
          .join('\n');
        const notes: string[] = [];
        if (retried) notes.push('No regex matches, so these are plain-text matches.');
        else if (literal)
          notes.push('The pattern is not a valid regex, so it was searched as plain text.');
        if (hits.length > shown.length)
          notes.push(
            `Showing ${shown.length} of ${hits.length} matches. Narrow the search with path or glob.`,
          );
        return {
          content: notes.length > 0 ? `${body}\n[${notes.join(' ')}]` : body,
          summary: `${plural(hits.length, 'match')} in ${plural(files, 'file')}`,
        };
      },
    };
  },
});
