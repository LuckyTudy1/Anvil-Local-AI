import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mean, median, mode } from '../src/stats.js';

test('mode returns the most frequent value', () => {
  assert.equal(mode([1, 2, 2, 3]), 2);
  assert.equal(mode([5]), 5);
  assert.equal(mode([-1, -1, 4]), -1);
});

test('mode picks the smallest value on ties', () => {
  assert.equal(mode([3, 1, 3, 1]), 1);
  assert.equal(mode([9, 7, 8]), 7);
});

test('mode throws on an empty array', () => {
  assert.throws(() => mode([]));
});

test('existing functions still work', () => {
  assert.equal(mean([2, 4]), 3);
  assert.equal(median([5, 1, 3]), 3);
});
