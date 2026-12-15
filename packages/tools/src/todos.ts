import { defineTool, toolError, type TodoItem } from '@anvil/core';
import { z } from 'zod';

const MAX_ITEMS = 30;

/** "- [x] text", "1. [ ] text", "[>] text". */
const BOXED = /^(?:[-*+]|\d+[.)])?\s*\[([^\]]?)\]\s*(.*)$/;
/** "- text", "1. text". */
const BULLET = /^(?:[-*+]|\d+[.)])\s+(.*)$/;

function statusOf(mark: string): TodoItem['status'] {
  if (mark === '' || mark === ' ') return 'todo';
  if (mark === 'x' || mark === 'X' || mark === '-') return 'done';
  return 'doing'; // ">", "~", "/", "*" and other marks
}

/** Parse a checklist, one item per line. Lines without a box are open items. */
export function parseTodos(text: string): TodoItem[] {
  const items: TodoItem[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    const boxed = BOXED.exec(line);
    if (boxed) {
      const itemText = (boxed[2] ?? '').trim();
      if (itemText !== '') items.push({ text: itemText, status: statusOf(boxed[1] ?? '') });
      continue;
    }
    const bullet = BULLET.exec(line);
    items.push({ text: (bullet?.[1] ?? line).trim(), status: 'todo' });
  }
  return items;
}

export function formatTodos(items: readonly TodoItem[]): string {
  const box = { todo: '[ ]', doing: '[>]', done: '[x]' } as const;
  return items.map((item) => `${box[item.status]} ${item.text}`).join('\n');
}

const STATUS_WORDS: Record<string, TodoItem['status']> = {
  done: 'done',
  completed: 'done',
  complete: 'done',
  finished: 'done',
  cancelled: 'done',
  in_progress: 'doing',
  doing: 'doing',
  active: 'doing',
  pending: 'todo',
  todo: 'todo',
  open: 'todo',
};

/** Models trained on other agents send a JSON list of {content, status}: turn it into lines. */
function listToText(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value
    .map((entry: unknown) => {
      if (typeof entry === 'string') return entry;
      if (entry === null || typeof entry !== 'object') return '';
      const record = entry as Record<string, unknown>;
      const text = [
        record.content,
        record.text,
        record.task,
        record.title,
        record.description,
      ].find((field): field is string => typeof field === 'string');
      if (text === undefined) return '';
      const word = typeof record.status === 'string' ? record.status.toLowerCase() : '';
      const status = record.done === true ? 'done' : (STATUS_WORDS[word] ?? 'todo');
      return formatTodos([{ text, status }]);
    })
    .join('\n');
}

export const updateTodosTool = defineTool({
  name: 'update_todos',
  description:
    'Keep a checklist for a task with several steps. Send the whole list every time, one item per line: "[x]" done, "[>]" doing now, "[ ]" not started. Update it as you finish steps. Skip it for small tasks.',
  input: z.object({
    todos: z.preprocess(
      listToText,
      z.string().min(1).describe('The whole checklist, one item per line'),
    ),
  }),
  kind: 'meta',
  tier: 'extended',
  example: { todos: '[x] Read the router\n[>] Add the /health route\n[ ] Run the tests' },
  argAliases: {
    items: 'todos',
    list: 'todos',
    tasks: 'todos',
    checklist: 'todos',
    todo: 'todos',
    plan: 'todos',
  },
  nameAliases: ['todo_write', 'todowrite', 'update_todo', 'todos', 'update_plan', 'set_todos'],
  rawParams: ['todos'],
  async prepare(input, ctx) {
    const items = parseTodos(input.todos);
    if (items.length === 0) {
      return toolError('The list is empty. Write one item per line, e.g. "[ ] Add the route".');
    }
    if (items.length > MAX_ITEMS) {
      return toolError(
        `The list has ${items.length} items. Keep it to the main steps, at most ${MAX_ITEMS}.`,
      );
    }
    return {
      preview: { title: 'Update the task list' },
      writes: false,
      run() {
        ctx.session.todos = items;
        const done = items.filter((item) => item.status === 'done').length;
        const text = formatTodos(items);
        const tail = done === items.length ? '\nEvery item is done.' : '';
        return Promise.resolve({
          content: `Task list updated (${done} of ${items.length} done):\n${text}${tail}`,
          summary: `${done} of ${items.length} done`,
          display: text,
        });
      },
    };
  },
});
