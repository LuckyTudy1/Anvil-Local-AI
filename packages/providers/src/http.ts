import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { AnvilError } from '@anvil/core';

/**
 * Minimal streaming HTTP client on node:http.
 *
 * Why not fetch: undici (Node's fetch) has a 300 s default headers timeout.
 * A local model on a CPU can legitimately spend longer than that processing a
 * long prompt before sending the first byte, and the failure looks like a
 * network error. node:http has no such timeout; cancellation is explicit via
 * AbortSignal, which is what an interactive agent wants anyway.
 */

export interface HttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  /** Fail if the server does not respond with headers within this many ms. */
  connectTimeoutMs?: number;
}

export interface HttpResponse {
  status: number;
  body: AsyncIterable<Buffer>;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export type HttpClient = (req: HttpRequest) => Promise<HttpResponse>;

function wrapResponse(res: IncomingMessage): HttpResponse {
  const text = async (): Promise<string> => {
    const chunks: Buffer[] = [];
    for await (const chunk of res) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  };
  return {
    status: res.statusCode ?? 0,
    body: res as AsyncIterable<Buffer>,
    text,
    json: async () => JSON.parse(await text()) as unknown,
  };
}

export const nodeHttpClient: HttpClient = (req) =>
  new Promise<HttpResponse>((resolve, reject) => {
    const url = new URL(req.url);
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const payload = req.body === undefined ? undefined : JSON.stringify(req.body);
    const headers: Record<string, string> = { accept: '*/*', ...req.headers };
    if (payload !== undefined) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(Buffer.byteLength(payload));
    }

    const clientReq = send(url, { method: req.method, headers, signal: req.signal }, (res) => {
      if (timer) clearTimeout(timer);
      resolve(wrapResponse(res));
    });
    let timer: NodeJS.Timeout | undefined;
    if (req.connectTimeoutMs !== undefined) {
      timer = setTimeout(() => {
        clientReq.destroy(new Error(`timed out after ${req.connectTimeoutMs} ms`));
      }, req.connectTimeoutMs);
    }
    clientReq.on('error', (error) => {
      if (timer) clearTimeout(timer);
      reject(error);
    });
    if (payload !== undefined) clientReq.write(payload);
    clientReq.end();
  });

/** Turn low-level connection failures into actionable messages. */
export function connectionError(providerId: string, baseUrl: string, error: unknown): AnvilError {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EHOSTUNREACH') {
    return new AnvilError(`Cannot reach provider "${providerId}" at ${baseUrl} (${code}).`, {
      hint:
        providerId === 'ollama'
          ? 'Is Ollama running? Start it with `ollama serve`, or run `anvil doctor`.'
          : 'Is the model server running? Run `anvil doctor` to see detected servers.',
      cause: error,
    });
  }
  return new AnvilError(
    `Request to provider "${providerId}" at ${baseUrl} failed: ${(error as Error).message}`,
    { cause: error },
  );
}

/** A failure after the reply started streaming: usually the server died. */
export function streamError(providerId: string, baseUrl: string, error: unknown): AnvilError {
  if (error instanceof AnvilError) return error;
  const detail = (error as NodeJS.ErrnoException).code ?? (error as Error).message;
  return new AnvilError(
    `Lost the connection to provider "${providerId}" at ${baseUrl} while the model was replying (${detail}).`,
    {
      hint: 'The model server may have crashed or run out of memory. Check its log, then try again.',
      cause: error,
    },
  );
}

/** Build an error from a non-2xx response, including the server's own message. */
export async function httpStatusError(
  providerId: string,
  res: HttpResponse,
  context: string,
): Promise<AnvilError> {
  let detail = '';
  try {
    const text = (await res.text()).trim();
    try {
      const parsed = JSON.parse(text) as { error?: unknown };
      const err = parsed.error;
      detail =
        typeof err === 'string'
          ? err
          : typeof err === 'object' && err !== null && 'message' in err
            ? String(err.message)
            : text;
    } catch {
      detail = text;
    }
  } catch {
    // The body was unreadable; the status alone will have to do.
  }
  const hint =
    res.status === 404 && /model/i.test(detail)
      ? 'The model is not installed. With Ollama, run `ollama pull <model>`.'
      : res.status === 401 || res.status === 403
        ? 'Check the API key environment variable configured for this provider.'
        : undefined;
  return new AnvilError(
    `Provider "${providerId}" returned HTTP ${res.status} for ${context}${detail ? `: ${detail.slice(0, 500)}` : '.'}`,
    { hint },
  );
}
