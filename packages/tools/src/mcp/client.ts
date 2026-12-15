import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { errorMessage } from '@anvil/core';

/**
 * A Model Context Protocol client (M5, D-024): JSON-RPC 2.0 over a child
 * process's stdio, or over Streamable HTTP. It covers what Anvil needs from
 * a server: the handshake, listing tools and calling them. Server-to-client
 * requests are answered with "method not found", except ping.
 */

export const MCP_PROTOCOL_VERSION = '2025-06-18';

type JsonRpcId = number | string;

export interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: JsonRpcId | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpTransport {
  start(onMessage: (message: JsonRpcMessage) => void, onClose: (error: Error) => void): void;
  send(message: JsonRpcMessage): Promise<void>;
  close(): Promise<void>;
}

export interface McpToolInfo {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; title?: string };
}

export interface McpContent {
  type: string;
  text?: string;
  mimeType?: string;
  resource?: { uri?: string; text?: string; mimeType?: string };
  uri?: string;
  name?: string;
}

export interface McpCallResult {
  content?: McpContent[];
  structuredContent?: unknown;
  isError?: boolean;
}

export class McpError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = 'McpError';
  }
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class McpClient {
  private nextId = 1;
  private readonly pending = new Map<JsonRpcId, Pending>();
  private closed: Error | undefined;
  serverInfo: { name?: string; version?: string } = {};

  constructor(
    readonly name: string,
    private readonly transport: McpTransport,
    private readonly timeoutMs = 60_000,
  ) {
    transport.start(
      (message) => this.handle(message),
      (error) => this.fail(error),
    );
  }

  /** The handshake: initialize, then the initialized notification. */
  async initialize(signal?: AbortSignal): Promise<void> {
    const result = (await this.request(
      'initialize',
      {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'anvil', version: '0.0.0' },
      },
      signal,
    )) as { serverInfo?: { name?: string; version?: string } } | undefined;
    this.serverInfo = result?.serverInfo ?? {};
    await this.notify('notifications/initialized');
  }

  /** Every tool the server offers, following pagination. */
  async listTools(signal?: AbortSignal): Promise<McpToolInfo[]> {
    const tools: McpToolInfo[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 50; page++) {
      const result = (await this.request(
        'tools/list',
        cursor !== undefined ? { cursor } : {},
        signal,
      )) as { tools?: McpToolInfo[]; nextCursor?: string } | undefined;
      tools.push(...(result?.tools ?? []));
      cursor = result?.nextCursor;
      if (!cursor) break;
    }
    return tools;
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<McpCallResult> {
    return (await this.request('tools/call', { name, arguments: args }, signal)) ?? {};
  }

  request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
    if (this.closed) return Promise.reject(this.closed);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.pending.delete(id);
      };
      const onAbort = () => {
        cleanup();
        void this.notify('notifications/cancelled', { requestId: id, reason: 'interrupted' });
        reject(new McpError(`${method} was interrupted.`));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new McpError(`The MCP server "${this.name}" did not answer ${method} in time.`));
      }, this.timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          cleanup();
          resolve(value);
        },
        reject: (error) => {
          cleanup();
          reject(error);
        },
        timer,
      });
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
      this.transport.send({ jsonrpc: '2.0', id, method, params }).catch((error: unknown) => {
        this.pending.get(id)?.reject(new McpError(errorMessage(error)));
      });
    });
  }

  async notify(method: string, params?: unknown): Promise<void> {
    if (this.closed) return;
    await this.transport
      .send({ jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) })
      .catch(() => undefined);
  }

  async close(): Promise<void> {
    this.fail(new McpError(`The MCP server "${this.name}" was closed.`));
    await this.transport.close();
  }

  private handle(message: JsonRpcMessage): void {
    if (message.method !== undefined) {
      // A request or notification from the server.
      if (message.id === undefined || message.id === null) return;
      const reply: JsonRpcMessage =
        message.method === 'ping'
          ? { jsonrpc: '2.0', id: message.id, result: {} }
          : {
              jsonrpc: '2.0',
              id: message.id,
              error: { code: -32601, message: `Anvil does not support ${message.method}.` },
            };
      void this.transport.send(reply).catch(() => undefined);
      return;
    }
    if (message.id === undefined || message.id === null) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    if (message.error) {
      pending.reject(new McpError(message.error.message, message.error.code));
    } else {
      pending.resolve(message.result);
    }
  }

  private fail(error: Error): void {
    this.closed ??= error;
    for (const pending of [...this.pending.values()]) pending.reject(error);
  }
}

/** A server started as a child process, speaking newline-delimited JSON on stdio. */
export class StdioTransport implements McpTransport {
  private child: ChildProcessWithoutNullStreams | undefined;
  private readonly stderr: string[] = [];

  constructor(
    private readonly name: string,
    private readonly command: string,
    private readonly args: readonly string[],
    private readonly options: { cwd: string; env?: Record<string, string> },
  ) {}

  start(onMessage: (message: JsonRpcMessage) => void, onClose: (error: Error) => void): void {
    const child = spawn(this.command, [...this.args], {
      cwd: this.options.cwd,
      env: { ...process.env, ...this.options.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      // npx and friends are .cmd scripts on Windows.
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    this.child = child;
    createInterface({ input: child.stdout }).on('line', (line) => {
      const text = line.trim();
      if (text === '') return;
      try {
        onMessage(JSON.parse(text) as JsonRpcMessage);
      } catch {
        // Servers sometimes log to stdout; ignore lines that are not JSON.
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      this.stderr.push(chunk);
      if (this.stderr.length > 50) this.stderr.shift();
    });
    child.on('error', (error) =>
      onClose(new McpError(`Could not start the MCP server "${this.name}": ${error.message}`)),
    );
    child.on('exit', (code, signal) => {
      const tail = this.stderr.join('').trim().split('\n').slice(-3).join(' | ');
      onClose(
        new McpError(
          `The MCP server "${this.name}" exited (${signal ?? `code ${code}`})${tail ? `: ${tail}` : ''}`,
        ),
      );
    });
  }

  send(message: JsonRpcMessage): Promise<void> {
    const child = this.child;
    if (!child || child.stdin.destroyed) {
      return Promise.reject(new McpError(`The MCP server "${this.name}" is not running.`));
    }
    return new Promise((resolve, reject) => {
      child.stdin.write(`${JSON.stringify(message)}\n`, (error) =>
        error ? reject(error) : resolve(),
      );
    });
  }

  close(): Promise<void> {
    const child = this.child;
    if (!child || child.exitCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 2000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      child.stdin.end();
      child.kill('SIGTERM');
    });
  }
}

/** A remote server over Streamable HTTP: one POST per message, JSON or SSE back. */
export class HttpTransport implements McpTransport {
  private sessionId: string | undefined;
  private onMessage: ((message: JsonRpcMessage) => void) | undefined;
  private readonly controller = new AbortController();

  constructor(
    private readonly name: string,
    private readonly url: string,
    private readonly headers: Record<string, string> = {},
  ) {}

  start(onMessage: (message: JsonRpcMessage) => void): void {
    this.onMessage = onMessage;
  }

  async send(message: JsonRpcMessage): Promise<void> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {}),
        ...(message.method !== 'initialize'
          ? { 'mcp-protocol-version': MCP_PROTOCOL_VERSION }
          : {}),
        ...this.headers,
      },
      body: JSON.stringify(message),
      signal: this.controller.signal,
    });
    const session = response.headers.get('mcp-session-id');
    if (session) this.sessionId = session;
    if (!response.ok) {
      const body = (await response.text().catch(() => '')).slice(0, 200);
      throw new McpError(
        `The MCP server "${this.name}" answered HTTP ${response.status}${body ? `: ${body}` : ''}`,
      );
    }
    if (response.status === 202 || !response.body) return;
    const type = response.headers.get('content-type') ?? '';
    if (type.includes('text/event-stream')) {
      await this.readEvents(response.body);
    } else {
      const text = await response.text();
      if (text.trim() === '') return;
      this.dispatch(JSON.parse(text) as JsonRpcMessage | JsonRpcMessage[]);
    }
  }

  private async readEvents(body: ReadableStream<Uint8Array>): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = '';
    let data: string[] = [];
    const flush = () => {
      if (data.length === 0) return;
      const payload = data.join('\n');
      data = [];
      try {
        this.dispatch(JSON.parse(payload) as JsonRpcMessage);
      } catch {
        // Not JSON-RPC: ignore.
      }
    };
    for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (line === '') flush();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    }
    flush();
  }

  private dispatch(payload: JsonRpcMessage | JsonRpcMessage[]): void {
    for (const message of Array.isArray(payload) ? payload : [payload]) this.onMessage?.(message);
  }

  async close(): Promise<void> {
    if (this.sessionId) {
      await fetch(this.url, {
        method: 'DELETE',
        headers: { 'mcp-session-id': this.sessionId, ...this.headers },
      }).catch(() => undefined);
    }
    this.controller.abort();
  }
}
