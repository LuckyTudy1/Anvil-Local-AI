import { once } from 'node:events';
import { createServer } from '../src/server.js';

export async function withServer(fn) {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}
