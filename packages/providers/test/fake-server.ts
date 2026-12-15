import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A tiny in-process HTTP server for adapter tests. Each route returns either a
 * JSON body or a list of raw chunks written with a small delay, so chunk
 * boundaries in the middle of lines and UTF-8 sequences are exercised.
 */

export interface Recorded {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: unknown;
}

export type Handler = (req: Recorded) =>
  | { status?: number; json: unknown }
  | {
      status?: number;
      chunks: Array<string | Buffer>;
      contentType?: string;
      /** Drop the connection after the chunks instead of ending the response. */
      crash?: boolean;
    };

export async function startFakeServer(routes: Record<string, Handler>) {
  const requests: Recorded[] = [];
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      void (async () => {
        const text = Buffer.concat(parts).toString('utf8');
        const recorded: Recorded = {
          method: req.method ?? '',
          url: req.url ?? '',
          headers: req.headers,
          body: text.length > 0 ? (JSON.parse(text) as unknown) : undefined,
        };
        requests.push(recorded);
        const handler = routes[`${recorded.method} ${recorded.url}`];
        if (!handler) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: `no route ${recorded.method} ${recorded.url}` }));
          return;
        }
        const out = handler(recorded);
        if ('json' in out) {
          res.writeHead(out.status ?? 200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(out.json));
          return;
        }
        res.writeHead(out.status ?? 200, { 'content-type': out.contentType ?? 'text/plain' });
        for (const chunk of out.chunks) {
          res.write(chunk);
          await new Promise((r) => setTimeout(r, 1));
        }
        if (out.crash) res.socket?.destroy();
        else res.end();
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Split a string into chunks of `size` bytes, deliberately cutting UTF-8 sequences. */
export function byteChunks(text: string, size: number): Buffer[] {
  const bytes = Buffer.from(text, 'utf8');
  const out: Buffer[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size));
  return out;
}
