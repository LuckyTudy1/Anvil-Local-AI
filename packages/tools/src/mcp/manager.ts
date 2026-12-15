import { defineTool, errorMessage, type AnyTool, type McpServerConfig } from '@anvil/core';
import { z } from 'zod';
import {
  HttpTransport,
  McpClient,
  StdioTransport,
  type McpCallResult,
  type McpToolInfo,
} from './client.js';

const MAX_DESCRIPTION = 1000;

/** "github" + "create_issue" → "github_create_issue", safe for every provider. */
export function mcpToolName(server: string, tool: string): string {
  return `${server}_${tool}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
}

/** Expand ${NAME} from the environment, so secrets stay out of config files. */
export function expandEnv(value: string, env: NodeJS.ProcessEnv = process.env): string {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => env[name] ?? '');
}

function expandAll(
  values: Record<string, string> | undefined,
  env: NodeJS.ProcessEnv,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values ?? {}).map(([key, value]) => [key, expandEnv(value, env)]),
  );
}

/** Flatten an MCP result into the text the model reads. */
export function mcpResultText(result: McpCallResult): string {
  const parts: string[] = [];
  for (const item of result.content ?? []) {
    if (item.type === 'text' && item.text !== undefined) parts.push(item.text);
    else if (item.type === 'resource' && item.resource?.text !== undefined) {
      parts.push(item.resource.text);
    } else if (item.type === 'resource_link' || item.type === 'resource') {
      parts.push(`[resource ${item.uri ?? item.resource?.uri ?? item.name ?? ''}]`);
    } else parts.push(`[${item.type} omitted]`);
  }
  if (parts.length === 0 && result.structuredContent !== undefined) {
    parts.push(JSON.stringify(result.structuredContent, null, 2));
  }
  return parts.join('\n').trim() || '(no output)';
}

/** One MCP tool as an Anvil tool: it asks before running, like any network tool. */
export function mcpTool(server: string, client: McpClient, info: McpToolInfo): AnyTool {
  const readOnly = info.annotations?.readOnlyHint === true;
  const description = (info.description ?? info.title ?? info.name).slice(0, MAX_DESCRIPTION);
  return defineTool({
    name: mcpToolName(server, info.name),
    description: `${description} (from the MCP server "${server}")`,
    input: z.record(z.string(), z.unknown()),
    parameters: info.inputSchema ?? { type: 'object', properties: {} },
    kind: 'network',
    tier: 'core',
    prepare(input, ctx) {
      const args = JSON.stringify(input);
      return Promise.resolve({
        preview: {
          title: `${server}: ${info.name}`,
          command: args.length > 300 ? `${args.slice(0, 299)}…` : args,
          reason: `calls the MCP server "${server}"`,
        },
        permissionKey: `mcp:${server}:${info.name}`,
        // The server may change files in the project: checkpoint unless it says it reads only.
        writes: !readOnly,
        async run() {
          try {
            const result = await client.callTool(info.name, input, ctx.signal);
            return {
              content: mcpResultText(result),
              ...(result.isError ? { isError: true } : {}),
            };
          } catch (error) {
            return { content: `${server}: ${errorMessage(error)}`, isError: true };
          }
        },
      });
    },
  });
}

export interface McpServerStatus {
  name: string;
  ok: boolean;
  tools: string[];
  error?: string;
  serverInfo?: string;
}

/** The session's MCP servers: started together, closed together. */
export class McpManager {
  private constructor(
    private readonly clients: McpClient[],
    readonly status: McpServerStatus[],
    readonly tools: AnyTool[],
  ) {}

  static async start(
    servers: Record<string, McpServerConfig>,
    options: { cwd: string; startTimeoutMs?: number; env?: NodeJS.ProcessEnv },
  ): Promise<McpManager> {
    const env = options.env ?? process.env;
    const entries = Object.entries(servers).filter(([, server]) => server.enabled);
    const started = await Promise.all(
      entries.map(async ([name, server]) => {
        const transport =
          server.url !== undefined
            ? new HttpTransport(name, server.url, expandAll(server.headers, env))
            : new StdioTransport(name, server.command!, server.args, {
                cwd: options.cwd,
                env: expandAll(server.env, env),
              });
        const client = new McpClient(name, transport, server.timeout * 1000);
        const signal = AbortSignal.timeout(options.startTimeoutMs ?? 30_000);
        try {
          await client.initialize(signal);
          const infos = await client.listTools(signal);
          const tools = infos.map((info) => mcpTool(name, client, info));
          const version = [client.serverInfo.name, client.serverInfo.version].filter(Boolean);
          return {
            client,
            tools,
            status: {
              name,
              ok: true,
              tools: tools.map((t) => t.name),
              ...(version.length > 0 ? { serverInfo: version.join(' ') } : {}),
            },
          };
        } catch (error) {
          await client.close().catch(() => undefined);
          return {
            client: undefined,
            tools: [],
            status: { name, ok: false, tools: [], error: errorMessage(error) },
          };
        }
      }),
    );
    return new McpManager(
      started.flatMap((s) => (s.client ? [s.client] : [])),
      started.map((s) => s.status),
      started.flatMap((s) => s.tools),
    );
  }

  /** Lines for the UI: one per server. */
  describe(): string[] {
    return this.status.map((s) =>
      s.ok
        ? `${s.name}: ${s.tools.length} tool${s.tools.length === 1 ? '' : 's'}${s.serverInfo ? ` (${s.serverInfo})` : ''}`
        : `${s.name}: failed to start: ${s.error ?? 'unknown error'}`,
    );
  }

  async close(): Promise<void> {
    await Promise.all(this.clients.map((client) => client.close().catch(() => undefined)));
  }
}
