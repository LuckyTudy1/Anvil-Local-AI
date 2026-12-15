import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helper.js';

// A crashed handler never answers: time out instead of hanging.
const post = (base, body) =>
  fetch(`${base}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(3000),
  });

test('valid items are created', async () => {
  await withServer(async (base) => {
    const res = await post(base, JSON.stringify({ name: 'hammer' }));
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { id: 1, name: 'hammer' });
  });
});

test('bad bodies get 400 with an error, and the server keeps running', async () => {
  await withServer(async (base) => {
    for (const body of ['{not json', JSON.stringify({}), JSON.stringify({ name: 42 }), JSON.stringify({ name: '' })]) {
      const res = await post(base, body);
      assert.equal(res.status, 400, `expected 400 for ${body}`);
      assert.equal(typeof (await res.json()).error, 'string');
    }
    assert.deepEqual(await (await fetch(`${base}/items`, { signal: AbortSignal.timeout(3000) })).json(), []);
  });
});
