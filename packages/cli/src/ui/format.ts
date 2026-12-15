import type { FileDiff, ToolCall, ToolResult, ToolStatus, TurnEndReason } from '@anvil/core';

/**
 * Presentation helpers shared by the TUI and the plain-text printer, so both
 * describe tool calls and results the same way.
 */

function str(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function oneLine(text: string, max = 80): string {
  const first = text.trim().split('\n')[0] ?? '';
  const more = text.trim().includes('\n') ? ' …' : '';
  const line = first + more;
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** A short human description of a tool call, e.g. "Read src/app.ts". */
export function describeCall(call: Pick<ToolCall, 'name' | 'arguments'>): string {
  const a = call.arguments;
  const path = str(a['path']);
  switch (call.name) {
    case 'read_file': {
      const range = a['start_line'] !== undefined ? ` from line ${str(a['start_line'])}` : '';
      return `Read ${path ?? '?'}${range}`;
    }
    case 'list_dir':
      return `List ${path ?? '.'}`;
    case 'glob':
      return `Find files ${str(a['pattern']) ?? '?'}`;
    case 'grep':
      return `Search ${JSON.stringify(str(a['pattern']) ?? '')}${path ? ` in ${path}` : ''}`;
    case 'edit_file':
      return `Edit ${path ?? '?'}`;
    case 'write_file':
      return `Write ${path ?? '?'}`;
    case 'run_command':
      return `Run ${oneLine(str(a['command']) ?? '?', 100)}`;
    case 'ask_user':
      return `Ask: ${oneLine(str(a['question']) ?? '?', 100)}`;
    case 'git':
      return `git ${str(a['action']) ?? '?'}`;
    case 'run_tests':
      return 'Run the tests';
    case 'update_todos':
      return 'Update the task list';
    case 'delegate':
      return `Delegate to ${str(a['agent']) ?? 'general'}: ${oneLine(str(a['task']) ?? '?', 90)}`;
    case 'review_changes':
      return 'Review the change';
    case 'find_symbol':
      return `Find symbol ${str(a['name']) ?? '?'}`;
    case 'file_outline':
      return `Outline ${path ?? '?'}`;
    default: {
      const args = Object.entries(a)
        .map(([k, v]) => `${k}=${oneLine(str(v) ?? '', 30)}`)
        .join(', ');
      return `${call.name}(${oneLine(args, 80)})`;
    }
  }
}

/** One-line outcome shown under a tool call. */
export function describeResult(result: ToolResult, status: ToolStatus): string {
  if (status === 'denied') return oneLine(result.content, 120);
  if (status === 'skipped') return 'skipped';
  if (result.summary && !result.isError) return result.summary;
  return oneLine(result.content, 120);
}

export type DiffLineKind = 'add' | 'del' | 'ctx' | 'hunk' | 'meta';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

export function diffLines(diff: FileDiff): DiffLine[] {
  const lines: DiffLine[] = [];
  for (const raw of diff.diff.split('\n')) {
    if (raw === '') continue;
    if (raw.startsWith('@@')) lines.push({ kind: 'hunk', text: raw });
    else if (raw.startsWith('+')) lines.push({ kind: 'add', text: raw });
    else if (raw.startsWith('-')) lines.push({ kind: 'del', text: raw });
    else if (raw.startsWith('\\')) lines.push({ kind: 'meta', text: raw });
    else lines.push({ kind: 'ctx', text: raw });
  }
  return lines;
}

export function diffHeader(diff: FileDiff): string {
  return `${diff.isNew ? 'new file ' : ''}${diff.path}  +${diff.added} -${diff.removed}`;
}

/** Keep the first and last lines of a long block; returns the omitted count. */
export function clipLines<T>(
  lines: readonly T[],
  max: number,
): { head: T[]; tail: T[]; omitted: number } {
  if (lines.length <= max) return { head: [...lines], tail: [], omitted: 0 };
  const headCount = Math.ceil(max * 0.7);
  const tailCount = max - headCount;
  return {
    head: lines.slice(0, headCount),
    tail: tailCount > 0 ? lines.slice(lines.length - tailCount) : [],
    omitted: lines.length - headCount - tailCount,
  };
}

export function turnEndText(reason: TurnEndReason, message?: string): string | undefined {
  switch (reason) {
    case 'done':
      return undefined;
    case 'aborted':
      return message ?? 'Interrupted.';
    case 'denied':
      return message ?? 'Stopped: you declined the action. Tell me what to do instead.';
    case 'max_steps':
    case 'stuck':
    case 'error':
      return message ?? `Stopped (${reason}).`;
  }
}

export function formatTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}
