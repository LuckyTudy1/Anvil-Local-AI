import { readFile } from 'node:fs/promises';
import {
  SandboxError,
  defineTool,
  toolError,
  type AnyTool,
  type ToolContext,
  type ToolResult,
} from '@anvil/core';
import { z } from 'zod';
import { extractSymbols, type SymbolDef } from './extract.js';
import { languageFor } from './languages.js';
import type { RepoIndex } from './repo-index.js';

/**
 * Tools backed by the code index. They share one RepoIndex per session; each
 * call refreshes it, which re-parses only files changed since the last call.
 */

async function resolve(
  ctx: ToolContext,
  path: string,
): Promise<{ abs: string; rel: string } | ToolResult> {
  try {
    const abs = await ctx.sandbox.resolve(path, 'read');
    return { abs, rel: ctx.sandbox.relative(abs) };
  } catch (error) {
    if (error instanceof SandboxError) return toolError(error.message);
    throw error;
  }
}

function qualified(def: SymbolDef): string {
  return def.container ? `${def.container}.${def.name}` : def.name;
}

export function findSymbolTool(index: RepoIndex): AnyTool {
  return defineTool({
    name: 'find_symbol',
    description:
      'Find where a function, class, method or type is defined: file, line and signature, plus the files that use it. More precise than grep for code names. Accepts "name" or "Class.method".',
    input: z.object({
      name: z.string().min(1).describe('Symbol name, e.g. parseConfig or UserService.save'),
    }),
    kind: 'read',
    tier: 'core',
    example: { name: 'parseConfig' },
    argAliases: { symbol: 'name', query: 'name', identifier: 'name', symbol_name: 'name' },
    nameAliases: ['find_definition', 'goto_definition', 'search_symbol', 'find_symbols'],
    async prepare(input, ctx) {
      return {
        preview: { title: `Find symbol ${input.name}` },
        writes: false,
        async run() {
          await index.refresh({ signal: ctx.signal });
          const matches = index.findSymbol(input.name, 15);
          if (matches.length === 0) {
            return {
              content: `No definition named ${input.name} in ${index.size} indexed source files. Try grep, or part of the name.`,
              summary: 'not found',
            };
          }
          const lines = matches.map(
            (m) => `${m.path}:${m.line}  ${m.kind} ${qualified(m)}\n    ${m.signature}`,
          );
          const name = matches[0]!.name;
          const refs = index.findReferences(name, 10);
          const users =
            refs.length > 0
              ? `${name} is used in: ${refs.map((r) => `${r.path} (${r.count})`).join(', ')}`
              : `${name} is not used in any other indexed file.`;
          return {
            content: `${lines.join('\n')}\n\n${users}`,
            summary: matches.length === 1 ? '1 definition' : `${matches.length} definitions`,
          };
        },
      };
    },
  });
}

export function fileOutlineTool(index: RepoIndex): AnyTool {
  return defineTool({
    name: 'file_outline',
    description:
      'List the functions, classes and methods in a source file with their line numbers, without reading the whole file. Use it on long files, then read_file only the lines you need.',
    input: z.object({ path: z.string().describe('Source file path relative to the project root') }),
    kind: 'read',
    tier: 'extended',
    example: { path: 'src/server.ts' },
    argAliases: { file: 'path', file_path: 'path', filename: 'path', filepath: 'path' },
    nameAliases: ['outline', 'list_symbols', 'document_symbols'],
    async prepare(input, ctx) {
      const resolved = await resolve(ctx, input.path);
      if ('content' in resolved) return resolved;
      const { abs, rel } = resolved;
      const spec = languageFor(rel);
      if (!spec) {
        return toolError(`${rel} is not a source file Anvil can outline. Use read_file instead.`);
      }
      return {
        preview: { title: `Outline ${rel}` },
        writes: false,
        async run() {
          await index.refresh({ signal: ctx.signal });
          let defs = index.file(rel)?.defs;
          if (!defs) {
            // Not indexed (ignored, or too large): outline it directly.
            let source: string;
            try {
              source = await readFile(abs, 'utf8');
            } catch {
              return toolError(`${rel} does not exist. Use glob to find the right path.`);
            }
            defs = (await extractSymbols(source, spec)).defs;
          }
          if (defs.length === 0) {
            return { content: `${rel} defines no functions or classes.`, summary: 'no symbols' };
          }
          const lines = defs.map(
            (d) => `${String(d.line).padStart(5)}  ${d.kind.padEnd(9)} ${qualified(d)}`,
          );
          return { content: `${rel}:\n${lines.join('\n')}`, summary: `${defs.length} symbols` };
        },
      };
    },
  });
}

/** The index-backed tools, sharing one index. */
export function indexTools(index: RepoIndex): AnyTool[] {
  return [findSymbolTool(index), fileOutlineTool(index)];
}
