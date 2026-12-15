// A tiny MCP server for tests: newline-delimited JSON-RPC on stdio.
// Tools: echo (paginated onto a second page), fail, and a read-only "now".
import { createInterface } from 'node:readline';

const pages = [
  [
    {
      name: 'echo',
      description: 'Echo the text back.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    },
    { name: 'fail', description: 'Always fails.', inputSchema: { type: 'object', properties: {} } },
  ],
  [
    {
      name: 'now',
      description: 'The time.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
    },
  ],
];

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
process.stdout.write('this server logs to stdout before speaking JSON\n');

createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line);
  if (message.id === undefined) return; // notifications
  const { id, method, params } = message;
  switch (method) {
    case 'initialize':
      // Ask the client something it does not support; it must answer and carry on.
      send({ jsonrpc: '2.0', id: 'server-1', method: 'roots/list' });
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'fake', version: '1.2.3' },
        },
      });
    case 'tools/list': {
      const page = params?.cursor === 'p2' ? 1 : 0;
      return send({
        jsonrpc: '2.0',
        id,
        result: { tools: pages[page], ...(page === 0 ? { nextCursor: 'p2' } : {}) },
      });
    }
    case 'tools/call':
      if (params.name === 'echo') {
        return send({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: `echo: ${params.arguments.text}` }] },
        });
      }
      if (params.name === 'fail') {
        return send({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: 'it broke' }], isError: true },
        });
      }
      return send({ jsonrpc: '2.0', id, result: { structuredContent: { now: 42 } } });
    default:
      return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `no ${method}` } });
  }
});
