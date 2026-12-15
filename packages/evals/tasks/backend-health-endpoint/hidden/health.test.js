import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helper.js';

test('GET /health', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });
});

test('other routes still work', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/users`)).status, 200);
    assert.equal((await fetch(`${base}/nope`)).status, 404);
  });
});
