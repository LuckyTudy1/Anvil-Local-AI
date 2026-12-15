import { describe, expect, it } from 'vitest';
import { formatTodos, parseTodos, updateTodosTool } from '../src/index.js';
import { call, project } from './helpers.js';

describe('parseTodos', () => {
  it('reads boxes, bullets and numbers', () => {
    expect(
      parseTodos(
        '- [x] Read the router\n2. [>] Add the route\n[ ] Run the tests\n- Write docs\n\n',
      ),
    ).toEqual([
      { text: 'Read the router', status: 'done' },
      { text: 'Add the route', status: 'doing' },
      { text: 'Run the tests', status: 'todo' },
      { text: 'Write docs', status: 'todo' },
    ]);
  });

  it('formats back to boxes', () => {
    const items = parseTodos('[X] a\n[~] b\n[] c');
    expect(formatTodos(items)).toBe('[x] a\n[>] b\n[ ] c');
  });
});

describe('update_todos', () => {
  it('stores the list in the session and shows it', async () => {
    const { ctx } = await project();
    const result = await call(updateTodosTool, { todos: '[x] one\n[ ] two' }, ctx);
    expect(result.isError).toBeUndefined();
    expect(result.summary).toBe('1 of 2 done');
    expect(result.display).toBe('[x] one\n[ ] two');
    expect(ctx.session.todos).toEqual([
      { text: 'one', status: 'done' },
      { text: 'two', status: 'todo' },
    ]);
  });

  it('accepts a JSON list of {content, status}', async () => {
    const { ctx } = await project();
    await call(
      updateTodosTool,
      {
        todos: [
          { content: 'one', status: 'completed' },
          { content: 'two', status: 'in_progress' },
          'three',
        ],
      },
      ctx,
    );
    expect(ctx.session.todos?.map((item) => item.status)).toEqual(['done', 'doing', 'todo']);
  });

  it('rejects an empty list', async () => {
    const { ctx } = await project();
    const result = await call(updateTodosTool, { todos: '[ ]\n' }, ctx);
    expect(result.isError).toBe(true);
    expect(ctx.session.todos).toBeUndefined();
  });
});
