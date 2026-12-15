import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate } from '../src/paginate.js';

const items = [1, 2, 3, 4, 5];

test('first page starts at the first item', () => {
  assert.deepEqual(paginate(items, 1, 2), { items: [1, 2], page: 1, totalPages: 3, hasNext: true });
});

test('last partial page is included', () => {
  assert.deepEqual(paginate(items, 3, 2), { items: [5], page: 3, totalPages: 3, hasNext: false });
});

test('exact multiple and out of range pages', () => {
  assert.equal(paginate([1, 2, 3, 4], 2, 2).totalPages, 2);
  assert.equal(paginate([1, 2, 3, 4], 2, 2).hasNext, false);
  assert.deepEqual(paginate(items, 4, 2).items, []);
  assert.equal(paginate([], 1, 10).totalPages, 0);
});
