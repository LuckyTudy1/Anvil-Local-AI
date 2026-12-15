import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transition } from '../src/game-state.js';

test('pause and resume', () => {
  assert.equal(transition('playing', 'pause'), 'paused');
  assert.equal(transition('paused', 'resume'), 'playing');
  assert.equal(transition('paused', 'quit'), 'menu');
});

test('paused ignores other events', () => {
  assert.equal(transition('paused', 'die'), 'paused');
  assert.equal(transition('paused', 'start'), 'paused');
  assert.equal(transition('menu', 'pause'), 'menu');
});

test('existing transitions', () => {
  assert.equal(transition('menu', 'start'), 'playing');
  assert.equal(transition('playing', 'die'), 'gameover');
  assert.equal(transition('gameover', 'restart'), 'playing');
});
