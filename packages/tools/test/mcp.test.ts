import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ConfigSchema, isToolAction, toolSpec, type McpServerConfig } from '@anvil/core';
import { expandEnv, McpManager, mcpResultText, mcpToolName } from '../src/index.js';
import { project } from './helpers.js';

const fixture = fileURLToPath(new URL('./fixtures/mcp-server.mjs', import.meta.url));

function server(config: Record<string, unknown>): McpServerConfig {
  return ConfigSchema.parse({ mcp: { servers: { fake: config } } }).mcp.servers.fake!;
}

describe('MCP over stdio', () => {
  it('lists tools across pages and calls them as Anvil tools', async () => {
    const { root, ctx } = await project();
    const manager = await McpManager.start(
      { fake: server({ command: process.execPath, args: [fixture] }) },
      { cwd: root },
    );
    try {
      expect(manager.describe()).toEqual(['fake: 3 tools (fake 1.2.3)']);
      expect(manager.tools.map((t) => t.name)).toEqual(['fake_echo', 'fake_fail', 'fake_now']);
      const [echo, fail, now] = manager.tools;

      expect(toolSpec(echo!)).toMatchObject({
        name: 'fake_echo',
        description: 'Echo the text back. (from the MCP server "fake")',
        parameters: { type: 'object', required: ['text'] },
      });
      const action = await echo!.prepare({ text: 'hi' }, ctx);
      if (!isToolAction(action)) throw new Error('expected an action');
      expect(echo!.kind).toBe('network');
      expect(action).toMatchObject({
        permissionKey: 'mcp:fake:echo',
        writes: true,
        preview: { title: 'fake: echo', command: '{"text":"hi"}' },
      });
      expect(await action.run()).toEqual({ content: 'echo: hi' });

      const failed = await fail!.prepare({}, ctx);
      if (!isToolAction(failed)) throw new Error('expected an action');
      expect(await failed.run()).toEqual({ content: 'it broke', isError: true });

      const clock = await now!.prepare({}, ctx);
      if (!isToolAction(clock)) throw new Error('expected an action');
      expect(clock.writes).toBe(false); // readOnlyHint
      expect((await clock.run()).content).toBe('{\n  "now": 42\n}');
    } finally {
      await manager.close();
    }
  });

  it('reports a server that cannot start without failing the others', async () => {
    const { root } = await project();
    const manager = await McpManager.start(
      {
        missing: server({ command: 'anvil-no-such-command-xyz' }),
        off: server({ command: 'whatever', enabled: false }),
      },
      { cwd: root, startTimeoutMs: 5000 },
    );
    expect(manager.tools).toEqual([]);
    expect(manager.describe()).toEqual([expect.stringMatching(/^missing: failed to start: /)]);
    await manager.close();
  });
});

describe('MCP over HTTP', () => {
  it('handles JSON and SSE responses and keeps the session id', async () => {
    const seen: Array<{ method?: string; session?: string }> = [];
    const http = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        if (req.method === 'DELETE') return res.writeHead(204).end();
        const message = JSON.parse(body) as { id?: number; method: string; params?: unknown };
        seen.push({ method: message.method, session: req.headers['mcp-session-id'] as string });
        if (message.id === undefined) return res.writeHead(202).end();
        if (message.method === 'initialize') {
          res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's-1' });
          return res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id: message.id,
              result: { serverInfo: { name: 'web' } },
            }),
          );
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const result =
          message.method === 'tools/list'
            ? { tools: [{ name: 'search', inputSchema: { type: 'object' } }] }
            : { content: [{ type: 'text', text: 'found it' }] };
        res.write(': keep-alive\n\n');
        res.end(
          `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n\n`,
        );
      });
    });
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    const { port } = http.address() as AddressInfo;
    const { root, ctx } = await project();
    const manager = await McpManager.start(
      {
        web: server({
          url: `http://127.0.0.1:${port}/mcp`,
          headers: { authorization: 'Bearer ${ANVIL_TEST_TOKEN}' },
        }),
      },
      { cwd: root, env: { ANVIL_TEST_TOKEN: 't0k' } },
    );
    try {
      expect(manager.describe()).toEqual(['web: 1 tool (web)']);
      const action = await manager.tools[0]!.prepare({ q: 'x' }, ctx);
      if (!isToolAction(action)) throw new Error('expected an action');
      expect(await action.run()).toEqual({ content: 'found it' });
      expect(seen.map((s) => `${s.method}:${s.session ?? '-'}`)).toEqual([
        'initialize:-',
        'notifications/initialized:s-1',
        'tools/list:s-1',
        'tools/call:s-1',
      ]);
    } finally {
      await manager.close();
      http.close();
    }
  });
});

describe('MCP helpers', () => {
  it('names, expands and flattens', () => {
    expect(mcpToolName('my.server', 'do thing')).toBe('my_server_do_thing');
    expect(expandEnv('Bearer ${T}-${MISSING}', { T: 'abc' })).toBe('Bearer abc-');
    expect(
      mcpResultText({
        content: [
          { type: 'text', text: 'a' },
          { type: 'image', mimeType: 'image/png' },
          { type: 'resource', resource: { uri: 'x', text: 'b' } },
        ],
      }),
    ).toBe('a\n[image omitted]\nb');
  });

  it('rejects a server with both or neither of command and url', () => {
    expect(() => server({})).toThrow(/either command/);
    expect(() => server({ command: 'x', url: 'http://a' })).toThrow(/either command/);
  });
});
