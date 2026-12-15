import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../src/router.js';

const list = () => 'list';
const show = () => 'show';
const post = () => 'post';
const router = new Router().add('/users', list).add('/users/:id', show).add('/users/:userId/posts/:postId', post);

test('static routes', () => {
  assert.deepEqual(router.match('/users'), { handler: list, params: {} });
});

test('parameters', () => {
  assert.deepEqual(router.match('/users/42'), { handler: show, params: { id: '42' } });
  assert.deepEqual(router.match('/users/42?tab=1'), { handler: show, params: { id: '42' } });
  assert.deepEqual(router.match('/users/7/posts/abc'), { handler: post, params: { userId: '7', postId: 'abc' } });
});

test('no match', () => {
  assert.equal(router.match('/users/42/extra'), null);
  assert.equal(router.match('/teams/1'), null);
  assert.equal(router.match('/users//posts/1'), null);
});
