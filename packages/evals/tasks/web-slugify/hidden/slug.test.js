import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/slug.js';

test('basic titles', () => {
  assert.equal(slugify('Hello World'), 'hello-world');
  assert.equal(slugify('  Hello,   World!  '), 'hello-world');
});

test('accents and symbols', () => {
  assert.equal(slugify('Crème Brûlée & Café'), 'creme-brulee-cafe');
  assert.equal(slugify('Über 9000 -- items'), 'uber-9000-items');
});

test('edge cases', () => {
  assert.equal(slugify('---'), '');
  assert.equal(slugify('a/b_c'), 'a-b-c');
});
