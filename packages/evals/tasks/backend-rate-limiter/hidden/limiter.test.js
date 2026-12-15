import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from '../src/limiter.js';

test('allows up to the limit per window', () => {
  let t = 0;
  const limiter = new RateLimiter(2, 1000, () => t);
  assert.equal(limiter.allow('a'), true);
  assert.equal(limiter.allow('a'), true);
  assert.equal(limiter.allow('a'), false);
  t = 999;
  assert.equal(limiter.allow('a'), false);
  t = 1000;
  assert.equal(limiter.allow('a'), true);
});

test('keys are independent', () => {
  let t = 5000;
  const limiter = new RateLimiter(1, 1000, () => t);
  assert.equal(limiter.allow('a'), true);
  assert.equal(limiter.allow('b'), true);
  assert.equal(limiter.allow('a'), false);
  t = 6000;
  assert.equal(limiter.allow('a'), true);
});
