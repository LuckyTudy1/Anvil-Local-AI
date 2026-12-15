import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cx } from '../src/classnames.js';

test('strings', () => {
  assert.equal(cx('btn', '', 'primary'), 'btn primary');
});

test('objects', () => {
  assert.equal(cx('btn', { active: true, hidden: false, large: 1 }), 'btn active large');
});

test('arrays, nested, and falsy values', () => {
  assert.equal(cx(['a', ['b', { c: true }]], null, undefined, false, 0, 'd'), 'a b c d');
  assert.equal(cx(), '');
});
