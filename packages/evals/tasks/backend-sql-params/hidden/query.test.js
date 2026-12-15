import { test } from 'node:test';
import assert from 'node:assert/strict';
import { select } from '../src/query.js';

test('no conditions', () => {
  assert.deepEqual(select('users').build(), { sql: 'SELECT * FROM users', params: [] });
});

test('values become placeholders', () => {
  assert.deepEqual(select('users').where('name', "O'Brien").build(), {
    sql: 'SELECT * FROM users WHERE name = ?',
    params: ["O'Brien"],
  });
  assert.deepEqual(select('orders').where('status', 'open').where('total', 10).build(), {
    sql: 'SELECT * FROM orders WHERE status = ? AND total = ?',
    params: ['open', 10],
  });
});
