import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Inventory } from '../src/inventory.js';

test('stacks into existing slots', () => {
  const inv = new Inventory();
  assert.equal(inv.add('arrow', 50), 0);
  assert.equal(inv.add('arrow', 30), 0);
  assert.deepEqual(inv.slots, [{ item: 'arrow', count: 80 }]);
});

test('splits across slots at 99', () => {
  const inv = new Inventory();
  inv.add('arrow', 90);
  inv.add('gem', 1);
  assert.equal(inv.add('arrow', 120), 0);
  assert.deepEqual(inv.slots, [
    { item: 'arrow', count: 99 },
    { item: 'gem', count: 1 },
    { item: 'arrow', count: 99 },
    { item: 'arrow', count: 12 },
  ]);
  assert.equal(inv.total('arrow'), 210);
});

test('returns what does not fit', () => {
  const inv = new Inventory();
  assert.equal(inv.add('stone', 1000), 10);
  assert.equal(inv.slots.length, 10);
  assert.equal(inv.add('stone', 5), 5);
  assert.equal(inv.add('gem', 1), 1);
});
