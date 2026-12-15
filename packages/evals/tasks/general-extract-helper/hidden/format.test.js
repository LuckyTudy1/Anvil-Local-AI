import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatDate, formatOrder, formatUser } from '../src/format.js';

test('formatDate', () => {
  assert.equal(formatDate(new Date('2024-03-05T10:00:00Z')), '2024-03-05');
  assert.equal(formatDate('2023-12-31T23:00:00Z'), '2023-12-31');
});

test('output is unchanged', () => {
  assert.equal(formatUser({ name: 'Ada', joined: '2021-01-09T00:00:00Z' }), 'Ada (joined 2021-01-09)');
  assert.equal(
    formatOrder({ id: 7, placed: '2022-11-30T12:00:00Z', total: 12.5 }),
    'Order #7 placed 2022-11-30: 12.50 EUR',
  );
});

test('the date code exists once', () => {
  const source = readFileSync('src/format.js', 'utf8');
  assert.ok((source.match(/padStart/g) ?? []).length <= 2, 'date formatting is still duplicated');
});
