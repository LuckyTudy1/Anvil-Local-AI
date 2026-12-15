import { readFile } from 'node:fs/promises';
import { defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { postEditWarnings } from './edit/checks.js';
import { removedDefinitions } from './edit/definitions.js';
import { findMatch } from './edit/match.js';
import { absorbRepeatedTail } from './edit/overlap.js';
import { diffStat, fileDiff } from './util/diff.js';
import { resolvePath } from './util/paths.js';
import { detectEol, findElision, fromLf, toLf, writeFileAtomic } from './util/text.js';

export const editFileTool = defineTool({
  name: 'edit_file',
  description: [
    'Change part of an existing file by replacing an exact block of text.',
    '<search> must be copied exactly from the file, including indentation, and must match only one place: include a few unchanged lines around the change if needed.',
    '<replace> is the new text for that block: everything in <search> is removed, so to add code next to existing code, repeat the <search> text in <replace> and add the new code before or after it. Do not copy any other existing code into <replace>. Write complete code; never use placeholders like "// ... existing code ...".',
    'To change several places, make several edit_file calls.',
  ].join(' '),
  input: z.object({
    path: z.string().describe('File to edit'),
    search: z.string().describe('Exact text to find, copied from the file'),
    replace: z.string().describe('Text to put in its place'),
  }),
  kind: 'write',
  tier: 'core',
  example: {
    path: 'src/server.ts',
    search: 'app.listen(3000);',
    replace: 'const port = Number(process.env.PORT ?? 3000);\napp.listen(port);',
  },
  rawParams: ['search', 'replace'],
  argAliases: {
    file_path: 'path',
    filepath: 'path',
    file: 'path',
    filename: 'path',
    old_string: 'search',
    old_str: 'search',
    old: 'search',
    find: 'search',
    original: 'search',
    old_text: 'search',
    new_string: 'replace',
    new_str: 'replace',
    new: 'replace',
    replacement: 'replace',
    new_text: 'replace',
    updated: 'replace',
  },
  nameAliases: ['replace_in_file', 'str_replace', 'search_replace', 'apply_edit', 'edit'],
  async prepare(input, ctx) {
    const resolved = await resolvePath(ctx, input.path, 'write');
    if (!resolved.ok) return resolved.error;
    const { abs, rel } = resolved;

    let original: string;
    try {
      original = await readFile(abs, 'utf8');
    } catch {
      return toolError(`${rel} does not exist. To create a new file, use write_file.`);
    }
    const eol = detectEol(original);
    const content = toLf(original);
    const search = toLf(input.search);
    const replace = toLf(input.replace);
    if (search === replace)
      return toolError(
        '<search> and <replace> are identical, so there is nothing to change. Put the new version of the lines in <replace>. If the file is already right, stop editing it and look for the real cause elsewhere: read the error output again, or read the file.',
      );

    const elision = findElision(replace, search);
    if (elision !== undefined) {
      return toolError(
        `<replace> contains the placeholder "${elision}". Write out the full code instead: everything in <search> is removed and replaced by exactly what you put in <replace>.`,
      );
    }

    const outcome = findMatch(content, search, replace);
    if (!outcome.ok) return toolError(`Could not edit ${rel}. ${outcome.message}`);
    const absorbed = absorbRepeatedTail(content, outcome.match);
    const match = absorbed?.match ?? outcome.match;
    const updated = content.slice(0, match.start) + match.replacement + content.slice(match.end);
    const diff = fileDiff(rel, content, updated);
    const note =
      match.strategy === 'exact' ? '' : ` (matched ignoring ${match.strategy.replace(/-/g, ' ')})`;
    const removed = removedDefinitions(content.slice(match.start, match.end), match.replacement);
    const removedNote =
      removed.length > 0
        ? ` Note: this edit deleted ${removed.join(', ')}. If you meant to keep ${removed.length === 1 ? 'it' : 'them'}, add ${removed.length === 1 ? 'it' : 'them'} back now.`
        : '';
    const absorbedNote = absorbed
      ? ` Note: <replace> repeated ${absorbed.lines} lines that already follow the <search> text, so Anvil kept one copy of ${absorbed.names.join(', ')} instead of two. Next time put only the <search> text and the new code in <replace>.`
      : '';

    return {
      preview: { title: `Edit ${rel}`, diffs: [diff], reason: 'changes a file' },
      writes: true,
      async run() {
        await writeFileAtomic(abs, fromLf(updated, eol));
        ctx.session.filesRead.add(rel);
        const warnings = await postEditWarnings(ctx, rel, content, updated);
        return {
          content: [
            `Edited ${rel}${note}: ${diffStat(diff)}.${removedNote}${absorbedNote}`,
            ...warnings,
          ].join('\n'),
          summary: `${diffStat(diff)}${removed.length > 0 ? `, deleted ${removed.join(', ')}` : ''}`,
          diffs: [diff],
        };
      },
    };
  },
});
