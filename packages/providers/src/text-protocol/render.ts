import type { JsonSchema, Message, ModelTier, ToolCall, ToolSpec } from '@anvil/core';

/**
 * Rendering side of the text protocol: the tool documentation appended to the
 * system prompt, and the conversion of canonical history (assistant tool calls,
 * tool results) into plain text messages for models without native tools.
 */

function valueToText(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

export function formatToolCall(call: Pick<ToolCall, 'name' | 'arguments'>): string {
  const params = Object.entries(call.arguments).map(([key, value]) => {
    const text = valueToText(value);
    // Multi-line values go on their own lines, which is how models write them back.
    return text.includes('\n') ? `<${key}>\n${text}\n</${key}>` : `<${key}>${text}</${key}>`;
  });
  return [`<tool_call name="${call.name}">`, ...params, '</tool_call>'].join('\n');
}

export function formatToolResult(name: string, content: string, isError?: boolean): string {
  const status = isError ? ' status="error"' : '';
  return `<tool_result name="${name}"${status}>\n${content}\n</tool_result>`;
}

function typeLabel(schema: JsonSchema): string {
  const type = schema.type;
  if (Array.isArray(schema.enum)) return `one of: ${schema.enum.map(String).join(', ')}`;
  if (type === 'array') {
    const items = schema.items as JsonSchema | undefined;
    return `list of ${items ? typeLabel(items) : 'values'}`;
  }
  return typeof type === 'string' ? type : 'value';
}

function renderTool(tool: ToolSpec, verbose: boolean): string {
  const props = (tool.parameters.properties ?? {}) as Record<string, JsonSchema>;
  const required = new Set((tool.parameters.required as string[] | undefined) ?? []);
  const lines = [`### ${tool.name}`, tool.description.trim()];
  const entries = Object.entries(props);
  if (entries.length > 0) {
    lines.push('Parameters:');
    for (const [name, schema] of entries) {
      const description = typeof schema.description === 'string' ? `: ${schema.description}` : '';
      const req = required.has(name) ? 'required' : 'optional';
      lines.push(`- ${name} (${typeLabel(schema)}, ${req})${description}`);
    }
  }
  // Large models do not need an example per tool; small ones copy them faithfully.
  if (tool.example && verbose) {
    lines.push('Example:', formatToolCall({ name: tool.name, arguments: tool.example }));
  }
  return lines.join('\n');
}

/**
 * The tool section of the system prompt. Written for a 7B reader: one format,
 * stated once, with a literal example per tool. The rules list the mistakes
 * small models actually make.
 */
export function renderToolInstructions(tools: readonly ToolSpec[], tier: ModelTier): string {
  const verbose = tier !== 'large';
  return [
    '# Tools',
    '',
    'You use tools to look at and change the project. To call a tool, write a tool call in exactly this format:',
    '',
    '<tool_call name="TOOL_NAME">',
    '<PARAMETER_NAME>value</PARAMETER_NAME>',
    '</tool_call>',
    '',
    'Rules:',
    '1. Write parameter values as plain text between the tags. Do not use JSON, quotes or escaping.',
    '2. Put code and file content between the tags exactly as it should appear in the file, with the same indentation.',
    '3. You may call several tools in one reply. After your tool calls, stop and wait. The results come back in <tool_result> blocks.',
    '4. Never write <tool_result> yourself.',
    '',
    '## Available tools',
    '',
    tools.map((tool) => renderTool(tool, verbose)).join('\n\n'),
  ].join('\n');
}

/**
 * Convert canonical history to text-protocol messages: the tool section is
 * appended to the first system message, assistant tool calls are written out
 * in the canonical format, and consecutive tool results and user messages
 * become one user message.
 */
export function toTextProtocolMessages(
  messages: readonly Message[],
  tools: readonly ToolSpec[],
  tier: ModelTier,
): Message[] {
  const out: Message[] = [];
  const instructions = tools.length > 0 ? renderToolInstructions(tools, tier) : '';
  let injected = instructions.length === 0;

  for (const message of messages) {
    switch (message.role) {
      case 'system': {
        if (!injected) {
          out.push({ role: 'system', content: `${message.content}\n\n${instructions}` });
          injected = true;
        } else {
          out.push(message);
        }
        break;
      }
      case 'user': {
        // Strict chat templates (Mistral, some Llama finetunes) reject two
        // user turns in a row, e.g. tool results followed by user guidance.
        const last = out.at(-1);
        if (last?.role === 'user') last.content = `${last.content}\n\n${message.content}`;
        else out.push({ ...message });
        break;
      }
      case 'assistant': {
        const calls = (message.toolCalls ?? []).map(formatToolCall);
        const content = [message.content.trim(), ...calls].filter((p) => p.length > 0).join('\n\n');
        out.push({ role: 'assistant', content });
        break;
      }
      case 'tool': {
        const result = formatToolResult(message.name, message.content, message.isError);
        const last = out.at(-1);
        if (last?.role === 'user') {
          last.content = `${last.content}\n\n${result}`;
        } else {
          out.push({ role: 'user', content: result });
        }
        break;
      }
    }
  }
  if (!injected) out.unshift({ role: 'system', content: instructions });
  return out;
}

/** Stop sequences that end a turn once the model starts imagining tool output. */
export const TEXT_PROTOCOL_STOPS = ['<tool_result'];
