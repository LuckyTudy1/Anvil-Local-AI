import { test } from 'node:test';
import assert from 'node:assert/strict';
import { move } from '../src/grid.js';

const map = ['#####', '#..##', '#...#', '#####'];
const at = (x, y) => ({ map, x, y });

test('moves onto floor', () => {
  assert.deepEqual(move(at(1, 1), 'right'), at(2, 1));
  assert.deepEqual(move(at(1, 1), 'down'), at(1, 2));
});

test('walls block', () => {
  assert.deepEqual(move(at(2, 1), 'right'), at(2, 1));
  assert.deepEqual(move(at(1, 1), 'up'), at(1, 1));
});

test('edges and unknown directions block', () => {
  const open = { map: ['..', '..'], x: 0, y: 0 };
  assert.deepEqual(move(open, 'left'), open);
  assert.deepEqual(move(open, 'up'), open);
  assert.deepEqual(move({ ...open, x: 1, y: 1 }, 'right'), { ...open, x: 1, y: 1 });
  assert.deepEqual(move(open, 'jump'), open);
});
