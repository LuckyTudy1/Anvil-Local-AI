import type { FileDiff } from '@anvil/core';
import { structuredPatch } from 'diff';

/** Unified diff (hunks only) between two versions of a file. */
export function fileDiff(path: string, before: string | undefined, after: string): FileDiff {
  const patch = structuredPatch(path, path, before ?? '', after, undefined, undefined, {
    context: 3,
  });
  const lines: string[] = [];
  let added = 0;
  let removed = 0;
  for (const hunk of patch.hunks) {
    lines.push(`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`);
    for (const line of hunk.lines) {
      if (line.startsWith('+')) added++;
      else if (line.startsWith('-')) removed++;
      lines.push(line);
    }
  }
  return { path, diff: lines.join('\n'), added, removed, isNew: before === undefined };
}

export function diffStat(diff: FileDiff): string {
  return diff.isNew
    ? `new file, ${diff.added} line${diff.added === 1 ? '' : 's'}`
    : `+${diff.added} -${diff.removed}`;
}
