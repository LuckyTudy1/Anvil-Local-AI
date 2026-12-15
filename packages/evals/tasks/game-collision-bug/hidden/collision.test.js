import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collisions, overlaps } from '../src/collision.js';

test('overlapping boxes', () => {
  assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), true);
  assert.equal(overlaps({ x: 0, y: 0, w: 30, h: 2 }, { x: 25, y: 1, w: 2, h: 2 }), true);
});

test('touching edges do not overlap', () => {
  assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 }), false);
  assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 10, w: 5, h: 5 }), false);
});

test('wide and tall boxes', () => {
  // Wide but short: no vertical overlap.
  assert.equal(overlaps({ x: 0, y: 0, w: 100, h: 5 }, { x: 50, y: 20, w: 5, h: 5 }), false);
  // Tall but narrow: no horizontal overlap.
  assert.equal(overlaps({ x: 0, y: 0, w: 5, h: 100 }, { x: 20, y: 50, w: 5, h: 5 }), false);
});

test('collisions lists pairs', () => {
  const boxes = [
    { x: 0, y: 0, w: 4, h: 4 },
    { x: 2, y: 2, w: 4, h: 4 },
    { x: 4, y: 0, w: 2, h: 2 },
  ];
  assert.deepEqual(collisions(boxes), [[0, 1]]);
});
