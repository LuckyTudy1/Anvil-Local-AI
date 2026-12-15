import type { ChatEvent, ToolSpec } from '@anvil/core';
import { describe, expect, it } from 'vitest';
import { ThinkTagSplitter } from '../src/content.js';
import {
  cleanValue,
  coerceValue,
  formatToolCall,
  parseLenientJson,
  parseXmlParams,
  TextToolCallParser,
  toTextProtocolMessages,
} from '../src/text-protocol/index.js';

const tools: ToolSpec[] = [
  {
    name: 'read_file',
    description: 'Read a file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path' },
        start_line: { type: 'integer' },
      },
      required: ['path'],
    },
    argAliases: { file_path: 'path', filepath: 'path', file: 'path' },
    example: { path: 'src/index.ts' },
  },
  {
    name: 'edit_file',
    description: 'Replace text in a file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        search: { type: 'string' },
        replace: { type: 'string' },
      },
      required: ['path', 'search', 'replace'],
    },
    rawParams: ['search', 'replace'],
    argAliases: { old_string: 'search', new_string: 'replace', file_path: 'path' },
  },
  {
    name: 'write_file',
    description: 'Write a file.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
    },
    rawParams: ['content'],
    nameAliases: ['write_to_file', 'create_file'],
  },
];

/** Feed `text` to a fresh parser in chunks of `size` characters. */
function run(text: string, size = Infinity): ChatEvent[] {
  const parser = new TextToolCallParser(tools);
  const events: ChatEvent[] = [];
  const step = Number.isFinite(size) ? size : text.length || 1;
  for (let i = 0; i < text.length; i += step) events.push(...parser.push(text.slice(i, i + step)));
  events.push(...parser.end());
  return events;
}

const textOf = (events: ChatEvent[]) =>
  events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('');
const callsOf = (events: ChatEvent[]) =>
  events.flatMap((e) =>
    e.type === 'tool_call' ? [{ name: e.call.name, args: e.call.arguments }] : [],
  );
const errorsOf = (events: ChatEvent[]) =>
  events.flatMap((e) => (e.type === 'tool_call_error' ? [e.error] : []));

/** Run at several chunk sizes; results must not depend on how the stream is split. */
function runAll(text: string) {
  const sizes = [Infinity, 1, 2, 3, 7, 16];
  const results = sizes.map((size) => {
    const events = run(text, size);
    return { text: textOf(events), calls: callsOf(events), errors: errorsOf(events) };
  });
  for (const result of results.slice(1)) expect(result).toEqual(results[0]);
  return results[0]!;
}

describe('TextToolCallParser: canonical format', () => {
  it('parses a single call and passes surrounding text through', () => {
    const r = runAll(
      'Let me look.\n<tool_call name="read_file">\n<path>src/a.ts</path>\n</tool_call>',
    );
    expect(r.text).toBe('Let me look.\n');
    expect(r.calls).toEqual([{ name: 'read_file', args: { path: 'src/a.ts' } }]);
  });

  it('preserves indentation in raw params and strips exactly one newline', () => {
    const src = [
      '<tool_call name="edit_file">',
      '<path>src/a.ts</path>',
      '<search>',
      '    return 1;',
      '</search>',
      '<replace>',
      '    return 2;',
      '',
      '</replace>',
      '</tool_call>',
    ].join('\n');
    expect(runAll(src).calls).toEqual([
      {
        name: 'edit_file',
        args: { path: 'src/a.ts', search: '    return 1;', replace: '    return 2;\n' },
      },
    ]);
  });

  it('keeps markup inside values, including a closer for the same tag in the last param', () => {
    const html = '<div class="a">\n  <content>nested</content>\n</div>';
    const src = `<tool_call name="write_file">\n<path>a.html</path>\n<content>\n${html}\n</content>\n</tool_call>`;
    expect(runAll(src).calls).toEqual([
      { name: 'write_file', args: { path: 'a.html', content: html } },
    ]);
  });

  it('does not end the call at a </tool_call> inside a parameter value', () => {
    const code = 'const end = "</tool_call>";';
    const src = `<tool_call name="write_file">\n<path>p.ts</path>\n<content>\n${code}\n</content>\n</tool_call>\nDone.`;
    const r = runAll(src);
    expect(r.calls).toEqual([{ name: 'write_file', args: { path: 'p.ts', content: code } }]);
    expect(r.text).toBe('\nDone.');
  });

  it('parses several calls in one reply', () => {
    const src =
      '<tool_call name="read_file"><path>a</path></tool_call>\n<tool_call name="read_file"><path>b</path></tool_call>';
    expect(runAll(src).calls.map((c) => c.args.path)).toEqual(['a', 'b']);
  });

  it('coerces scalar values to the schema type', () => {
    const r = runAll(
      '<tool_call name="read_file"><path>a</path><start_line>12</start_line></tool_call>',
    );
    expect(r.calls[0]!.args).toEqual({ path: 'a', start_line: 12 });
  });

  it('maps argument aliases and tool-name variants', () => {
    const r = runAll('<tool_call name="ReadFile"><file_path>a.ts</file_path></tool_call>');
    expect(r.calls).toEqual([{ name: 'read_file', args: { path: 'a.ts' } }]);
  });
});

describe('TextToolCallParser: repairs', () => {
  it('closes a call left open at end of message', () => {
    expect(runAll('<tool_call name="read_file">\n<path>src/a.ts</path>\n').calls).toEqual([
      { name: 'read_file', args: { path: 'src/a.ts' } },
    ]);
  });

  it('closes an unclosed parameter at the next known parameter', () => {
    const r = runAll(
      '<tool_call name="edit_file">\n<path>a.ts\n<search>x</search>\n<replace>y</replace>\n</tool_call>',
    );
    expect(r.calls).toEqual([
      { name: 'edit_file', args: { path: 'a.ts', search: 'x', replace: 'y' } },
    ]);
  });

  it('drops a markdown fence wrapped around the call', () => {
    const r = runAll(
      'Sure.\n```xml\n<tool_call name="read_file">\n<path>a</path>\n</tool_call>\n```\nThen more.',
    );
    expect(r.text).toBe('Sure.\nThen more.');
    expect(r.calls).toHaveLength(1);
  });

  it('unwraps a fenced code block inside a parameter', () => {
    const src =
      '<tool_call name="write_file">\n<path>a.py</path>\n<content>\n```python\nprint(1)\n```\n</content>\n</tool_call>';
    expect(runAll(src).calls[0]!.args.content).toBe('print(1)');
  });

  it('discards a hallucinated tool result and everything after it', () => {
    const r = runAll(
      '<tool_call name="read_file"><path>a</path></tool_call>\n<tool_result>fake</tool_result> more',
    );
    expect(r.calls).toHaveLength(1);
    expect(r.text).not.toContain('fake');
  });

  it('ends an unclosed call when the next call starts', () => {
    const r = runAll(
      '<tool_call name="read_file"><path>a</path>\n<tool_call name="read_file"><path>b</path></tool_call>',
    );
    expect(r.calls.map((c) => c.args.path)).toEqual(['a', 'b']);
  });

  it('reports an unknown tool as an error instead of throwing', () => {
    const r = runAll('<tool_call name="delete_everything"><path>/</path></tool_call>');
    expect(r.calls).toEqual([]);
    expect(r.errors[0]).toMatch(/Unknown tool "delete_everything". Available tools: read_file/);
  });

  it('reports a call without a name', () => {
    expect(runAll('<tool_call>\n<path>a</path>\n</tool_call>').errors[0]).toMatch(/no tool name/);
  });
});

describe('TextToolCallParser: other formats models use', () => {
  it('Hermes JSON inside <tool_call>', () => {
    const r = runAll(
      '<tool_call>\n{"name": "read_file", "arguments": {"path": "a.ts"}}\n</tool_call>',
    );
    expect(r.calls).toEqual([{ name: 'read_file', args: { path: 'a.ts' } }]);
  });

  it('Hermes JSON with trailing commas, single quotes and a stringified arguments field', () => {
    const r = runAll(
      `<tool_call>{'name': 'read_file', 'arguments': '{"path": "a.ts",}',}</tool_call>`,
    );
    expect(r.calls).toEqual([{ name: 'read_file', args: { path: 'a.ts' } }]);
  });

  it('Qwen3-Coder <function=…> format, with and without a wrapper', () => {
    const fn =
      '<function=edit_file>\n<parameter=path>\na.ts\n</parameter>\n<parameter=search>\n  x\n</parameter>\n<parameter=replace>\n  y\n</parameter>\n</function>';
    const expected = [{ name: 'edit_file', args: { path: 'a.ts', search: '  x', replace: '  y' } }];
    expect(runAll(fn).calls).toEqual(expected);
    expect(runAll(`<tool_call>\n${fn}\n</tool_call>`).calls).toEqual(expected);
  });

  it('Cline-style tags named after the tool, including name aliases', () => {
    const r = runAll(
      '<write_to_file>\n<path>a.txt</path>\n<content>\nhi\n</content>\n</write_to_file>',
    );
    expect(r.calls).toEqual([{ name: 'write_file', args: { path: 'a.txt', content: 'hi' } }]);
  });

  it('fenced JSON as a last resort when no tagged call was found', () => {
    const r = runAll(
      'I will read it.\n```json\n{"name": "read_file", "arguments": {"path": "x"}}\n```',
    );
    expect(r.calls).toEqual([{ name: 'read_file', args: { path: 'x' } }]);
  });

  it('ignores ordinary JSON and ordinary markup in prose', () => {
    const r = runAll(
      'Use <div> and <b>bold</b>. Config:\n```json\n{"name": "my-app", "version": "1.0.0"}\n```',
    );
    expect(r.calls).toEqual([]);
    expect(r.text).toContain('<div>');
  });

  it('passes a lone < and partial-looking text through at end of stream', () => {
    expect(runAll('a < b and <tool').text).toBe('a < b and <tool');
  });
});

describe('ThinkTagSplitter', () => {
  it('splits reasoning across arbitrary chunk boundaries', () => {
    const input = 'A<think>pondering</think>B';
    for (const size of [1, 2, 3, 5, 100]) {
      const splitter = new ThinkTagSplitter(new TextToolCallParser(tools));
      const events: ChatEvent[] = [];
      for (let i = 0; i < input.length; i += size)
        events.push(...splitter.push(input.slice(i, i + size)));
      events.push(...splitter.end());
      const reasoning = events.flatMap((e) => (e.type === 'reasoning' ? [e.delta] : [])).join('');
      expect(reasoning).toBe('pondering');
      expect(textOf(events)).toBe('AB');
    }
  });

  it('drops a stray closing tag', () => {
    const splitter = new ThinkTagSplitter(new TextToolCallParser(tools));
    const events = [...splitter.push('done thinking</think>answer'), ...splitter.end()];
    expect(textOf(events)).toBe('done thinkinganswer');
  });
});

describe('helpers', () => {
  it('parseLenientJson repairs common mistakes', () => {
    expect(parseLenientJson("{'a': True, b: None, 'c': [1, 2,],}")).toEqual({
      a: true,
      b: null,
      c: [1, 2],
    });
    expect(parseLenientJson('{"code": "line1\nline2"}')).toEqual({ code: 'line1\nline2' });
    expect(parseLenientJson('{"a": {"b": 1')).toEqual({ a: { b: 1 } });
    expect(parseLenientJson('Here: {"a": 1} hope that helps')).toEqual({ a: 1 });
    expect(parseLenientJson('// comment\n{"a": 1 /* x */}')).toEqual({ a: 1 });
    expect(parseLenientJson('not json')).toBeUndefined();
  });

  it('coerceValue converts only unambiguous values', () => {
    expect(coerceValue('42', { type: 'integer' })).toBe(42);
    expect(coerceValue('yes', { type: 'boolean' })).toBe(true);
    expect(coerceValue('["a","b"]', { type: 'array' })).toEqual(['a', 'b']);
    expect(coerceValue('a.ts\nb.ts', { type: 'array' })).toEqual(['a.ts', 'b.ts']);
    expect(coerceValue('forty', { type: 'integer' })).toBe('forty');
    expect(coerceValue('42', { type: 'string' })).toBe('42');
  });

  it('cleanValue trims non-raw values only', () => {
    expect(cleanValue('\n  a.ts  \n', false)).toBe('a.ts');
    expect(cleanValue('\n  code\n', true)).toBe('  code');
  });

  it('parseXmlParams keeps the first value for duplicated tags', () => {
    expect(parseXmlParams('<a>1</a><a>2</a>')).toEqual({ a: '1' });
  });

  it('formatToolCall output round-trips through the parser', () => {
    const call = {
      name: 'edit_file',
      arguments: { path: 'a.ts', search: '  a\n  b', replace: '  c' },
    };
    expect(runAll(formatToolCall(call)).calls).toEqual([{ name: call.name, args: call.arguments }]);
  });
});

describe('toTextProtocolMessages', () => {
  it('injects tool docs, serialises calls and merges consecutive results', () => {
    const out = toTextProtocolMessages(
      [
        { role: 'system', content: 'You are Anvil.' },
        { role: 'user', content: 'Read a and b' },
        {
          role: 'assistant',
          content: 'Reading.',
          toolCalls: [
            { id: '1', name: 'read_file', arguments: { path: 'a' } },
            { id: '2', name: 'read_file', arguments: { path: 'b' } },
          ],
        },
        { role: 'tool', toolCallId: '1', name: 'read_file', content: 'A' },
        { role: 'tool', toolCallId: '2', name: 'read_file', content: 'oops', isError: true },
      ],
      tools,
      'small',
    );
    expect(out).toHaveLength(4);
    expect(out[0]!.content).toContain('### read_file');
    expect(out[0]!.content).toContain('<path>src/index.ts</path>');
    expect(out[2]!.content).toContain('<tool_call name="read_file">\n<path>b</path>\n</tool_call>');
    expect(out[3]!.role).toBe('user');
    expect(out[3]!.content).toContain('<tool_result name="read_file">\nA\n</tool_result>');
    expect(out[3]!.content).toContain('<tool_result name="read_file" status="error">');
  });

  it('never emits two user turns in a row', () => {
    const history = [
      { role: 'system' as const, content: 'S' },
      { role: 'user' as const, content: 'task' },
      {
        role: 'assistant' as const,
        content: '',
        toolCalls: [{ id: '1', name: 'read_file', arguments: { path: 'a' } }],
      },
      { role: 'tool' as const, toolCallId: '1', name: 'read_file', content: 'A' },
      { role: 'user' as const, content: 'Guidance: hurry' },
    ];
    const out = toTextProtocolMessages(history, tools, 'small');
    expect(out.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(out[3]!.content).toMatch(/<\/tool_result>\n\nGuidance: hurry$/);
    expect(history[4]!.content).toBe('Guidance: hurry'); // input untouched
  });
});
