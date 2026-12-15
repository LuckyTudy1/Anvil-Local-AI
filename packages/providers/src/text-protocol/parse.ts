import { randomUUID } from 'node:crypto';
import type { ChatEvent, ToolSpec } from '@anvil/core';
import type { ContentProcessor } from '../content.js';
import { parseLenientJson } from './json-repair.js';
import { normalizeToolCall, resolveArgName, resolveToolName } from './normalize.js';

/**
 * Streaming, tolerant parser for tool calls written as text (DESIGN.md §6).
 *
 * Accepted shapes, so a model that slips into a format it was trained on
 * still works:
 *   <tool_call name="x"><p>v</p></tool_call>             Anvil canonical
 *   <tool_call>{"name":"x","arguments":{…}}</tool_call>   Hermes / Qwen2.5
 *   <function=x><parameter=p>v</parameter></function>      Qwen3-Coder
 *   <x><p>v</p></x>  (x a known tool)                      Cline style
 *   ```json {"name":"x","arguments":{…}} ```               fallback, end of message
 *
 * Text outside calls streams through as `text` events with minimal hold-back
 * (only a possible partial tag or fence line is held). A hallucinated
 * `<tool_result` ends parsing: everything after it is the model talking to
 * itself.
 */

export function newToolCallId(): string {
  return `call_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function canonical(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

type BlockKind = 'tool_call' | 'function' | 'named';

interface OpenBlock {
  kind: BlockKind;
  /** Tool name if known from the opener (function=x, <x>, name="x"). */
  name: string | undefined;
  /** For named blocks: the literal tag used, to find its closer. */
  tag: string;
  /** Raw text of the opener, for error reports. */
  opener: string;
}

type OpenerMatch =
  | { type: 'block'; length: number; block: OpenBlock }
  | { type: 'strip'; length: number }
  | { type: 'discard' }
  | { type: 'partial' }
  | { type: 'none' };

const TOOL_CALL_OPEN = /^<tool[_-]?call(?:\s([^>]*))?>/i;
const FUNCTION_OPEN = /^<function=([^>\s]+)\s*>/;
/** Stray closers and the plural wrapper some models put around several calls. */
const STRIP_TAG = /^(?:<\/(?:tool[_-]?calls?|function)>|<tool[_-]?calls>)/i;
const TOOL_RESULT = /^<tool[_-]?result/i;
const NAME_ATTR = /\bname\s*=\s*["']?([\w.-]+)["']?/i;

/** Strip one leading and one trailing newline; unwrap a value that is one fenced block. */
export function cleanValue(value: string, raw: boolean): string {
  let v = value.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  const fenced = /^\s*```[\w+.-]*[ \t]*\r?\n([\s\S]*?)\r?\n?[ \t]*```\s*$/.exec(v);
  if (fenced) v = fenced[1] ?? '';
  return raw ? v : v.trim();
}

function paramNameSet(spec: ToolSpec | undefined): Set<string> {
  if (!spec) return new Set();
  const props = spec.parameters.properties;
  const names = typeof props === 'object' && props !== null ? Object.keys(props) : [];
  return new Set([...names, ...Object.keys(spec.argAliases ?? {})].map(canonical));
}

const TAG_OPEN = /<([A-Za-z_][\w.-]*)(?:\s[^>]*)?>/g;

function nextKnownOpener(
  body: string,
  from: number,
  known: Set<string>,
  except?: string,
): number | undefined {
  TAG_OPEN.lastIndex = from;
  for (let m = TAG_OPEN.exec(body); m; m = TAG_OPEN.exec(body)) {
    const name = canonical(m[1]!);
    if (known.has(name) && name !== except) return m.index;
  }
  return undefined;
}

/**
 * Parse flat `<param>value</param>` pairs. Values may contain arbitrary markup
 * (HTML, XML, JSX); only a closer for the same name ends a value. For the last
 * known parameter the last matching closer is used, so file content that
 * itself contains `</content>` survives. An unclosed parameter runs to the
 * next known parameter tag or the end of the block.
 */
export function parseXmlParams(body: string, spec?: ToolSpec): Record<string, string> {
  const known = paramNameSet(spec);
  const params: Record<string, string> = {};
  let pos = 0;
  for (;;) {
    TAG_OPEN.lastIndex = pos;
    const m = TAG_OPEN.exec(body);
    if (!m) break;
    const tag = m[1]!;
    const valueStart = m.index + m[0].length;
    const closer = `</${tag}>`;
    const first = body.indexOf(closer, valueStart);
    let value: string;
    if (first === -1) {
      const end = nextKnownOpener(body, valueStart, known, canonical(tag)) ?? body.length;
      value = body.slice(valueStart, end);
      pos = end;
    } else {
      const moreParams =
        known.size === 0 ||
        nextKnownOpener(body, first + closer.length, known, canonical(tag)) !== undefined;
      const close = moreParams ? first : body.lastIndexOf(closer);
      value = body.slice(valueStart, close);
      pos = close + closer.length;
    }
    if (!(tag in params)) params[tag] = value;
  }
  return params;
}

function parseQwenParams(body: string): Record<string, string> {
  const params: Record<string, string> = {};
  const re =
    /<parameter=([^>\s]+)\s*>([\s\S]*?)(?:<\/parameter>|(?=<parameter=)|(?=<\/function>)|$)/g;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    params[m[1]!] = m[2] ?? '';
  }
  return params;
}

function stripOuterFence(text: string): string {
  const fenced = /^\s*```[\w+.-]*[ \t]*\r?\n([\s\S]*?)\r?\n?[ \t]*```\s*$/.exec(text);
  return fenced ? (fenced[1] ?? '') : text;
}

/** Extract {name, arguments} from the many JSON shapes models use for a call. */
function callFromJson(value: unknown): { name?: string; args?: unknown } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const obj = value as Record<string, unknown>;
  const fn = obj.function;
  if (typeof fn === 'object' && fn !== null && !Array.isArray(fn)) return callFromJson(fn);
  const name = [obj.name, obj.tool, obj.tool_name, obj.function].find(
    (n): n is string => typeof n === 'string',
  );
  let args = obj.arguments ?? obj.parameters ?? obj.args ?? obj.input ?? obj.params;
  if (typeof args === 'string') args = parseLenientJson(args) ?? args;
  return { name, args };
}

type Outcome =
  { ok: true; name: string; arguments: Record<string, unknown> } | { ok: false; error: string };

function applyCleaning(name: string, raw: Record<string, string>, tools: readonly ToolSpec[]) {
  const spec = resolveToolName(name, tools);
  const rawParams = new Set(spec?.rawParams ?? []);
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const real = spec ? resolveArgName(key, spec) : key;
    cleaned[key] = cleanValue(value, rawParams.has(real));
  }
  return cleaned;
}

export function parseBlock(block: OpenBlock, body: string, tools: readonly ToolSpec[]): Outcome {
  let name = block.name;
  let args: unknown;
  const inner = stripOuterFence(body);
  const trimmed = inner.trim();

  if (block.kind === 'function') {
    if (!name) return { ok: false, error: 'The <function=...> tag has no tool name.' };
    args = applyCleaning(name, parseQwenParams(inner), tools);
  } else if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = parseLenientJson(trimmed);
    const call = callFromJson(json);
    if (!call) return { ok: false, error: 'The tool call body is not valid JSON.' };
    if (call.name !== undefined) {
      name = call.name;
      args = call.args;
    } else {
      args = json; // name came from the opener; the whole object is the arguments
    }
  } else if (/<function=/.test(inner)) {
    const fn = FUNCTION_OPEN.exec(inner.slice(inner.indexOf('<function=')));
    name = fn?.[1] ?? name;
    if (!name) return { ok: false, error: 'The <function=...> tag has no tool name.' };
    args = applyCleaning(name, parseQwenParams(inner), tools);
  } else {
    const spec = name ? resolveToolName(name, tools) : undefined;
    const params = parseXmlParams(inner, spec);
    if (!name) {
      const nameKey = Object.keys(params).find((k) => /^(name|tool|tool_?name)$/i.test(k));
      if (nameKey) {
        name = params[nameKey]!.trim();
        delete params[nameKey];
        const argsKey = Object.keys(params).find((k) => /^(arguments|parameters|args)$/i.test(k));
        if (argsKey) {
          const nested = params[argsKey]!;
          const json = parseLenientJson(nested);
          const spec2 = resolveToolName(name, tools);
          args =
            json && typeof json === 'object'
              ? json
              : applyCleaning(name, parseXmlParams(nested, spec2), tools);
        }
      }
    }
    if (!name)
      return { ok: false, error: 'The tool call has no tool name. Use <tool_call name="...">.' };
    args ??= applyCleaning(name, params, tools);
  }

  if (!name) return { ok: false, error: 'The tool call has no tool name.' };
  const normalized = normalizeToolCall(name, args, tools);
  return normalized.ok
    ? { ok: true, name: normalized.name, arguments: normalized.arguments }
    : { ok: false, error: normalized.error };
}

/** Find JSON tool calls in fenced blocks or as the whole message (end-of-message fallback). */
export function findJsonToolCalls(text: string, tools: readonly ToolSpec[]): Outcome[] {
  const candidates: string[] = [];
  const fence = /```(?:json|tool_call|tool)?[ \t]*\r?\n([\s\S]*?)```/g;
  for (let m = fence.exec(text); m; m = fence.exec(text)) candidates.push(m[1] ?? '');
  const whole = text.trim();
  if (candidates.length === 0 && whole.startsWith('{') && whole.endsWith('}'))
    candidates.push(whole);

  const out: Outcome[] = [];
  for (const candidate of candidates) {
    const json = parseLenientJson(candidate);
    const items = Array.isArray(json) ? (json as unknown[]) : [json];
    for (const item of items) {
      const call = callFromJson(item);
      if (!call?.name || !resolveToolName(call.name, tools)) continue;
      const normalized = normalizeToolCall(call.name, call.args, tools);
      out.push(
        normalized.ok
          ? { ok: true, name: normalized.name, arguments: normalized.arguments }
          : { ok: false, error: normalized.error },
      );
    }
  }
  return out;
}

const FENCE_LINE = /(?:^|\n)([ \t]*`{1,3}[\w+.-]*[ \t]*\r?\n?)$/;

export class TextToolCallParser implements ContentProcessor {
  private buffer = '';
  private mode: 'text' | 'block' | 'discard' = 'text';
  private block: OpenBlock | undefined;
  private heldFence = '';
  private justClosedBlock = false;
  private postBlockSpace = '';
  private sawCall = false;
  private allText = '';
  private readonly toolTags: Array<{ tag: string; name: string }>;

  constructor(private readonly tools: readonly ToolSpec[]) {
    this.toolTags = tools.flatMap((t) =>
      [t.name, ...(t.nameAliases ?? [])].map((tag) => ({ tag: `<${tag}>`, name: t.name })),
    );
  }

  push(delta: string): ChatEvent[] {
    this.buffer += delta;
    const out: ChatEvent[] = [];
    this.drain(out, false);
    return out;
  }

  end(): ChatEvent[] {
    const out: ChatEvent[] = [];
    this.drain(out, true);
    if (this.mode === 'block' && this.block) {
      this.finishBlock(out, this.buffer, this.block);
      this.buffer = '';
    } else if (this.mode === 'text') {
      this.emitText(out, this.heldFence + this.buffer, true);
      this.heldFence = '';
      this.buffer = '';
    }
    if (!this.sawCall) {
      for (const outcome of findJsonToolCalls(this.allText, this.tools)) {
        out.push(this.outcomeEvent(outcome, this.allText));
      }
    }
    return out;
  }

  private drain(out: ChatEvent[], final: boolean): void {
    while (this.buffer.length > 0) {
      if (this.mode === 'discard') {
        this.buffer = '';
        return;
      }
      if (this.mode === 'block') {
        if (!this.consumeBlock(out, final)) return;
        continue;
      }
      if (!this.consumeText(out, final)) return;
    }
  }

  /** Returns false when more input is needed. */
  private consumeText(out: ChatEvent[], final: boolean): boolean {
    let searchFrom = 0;
    for (;;) {
      const lt = this.buffer.indexOf('<', searchFrom);
      if (lt === -1) {
        this.emitTextHoldingFence(out, this.buffer, final);
        this.buffer = '';
        return false;
      }
      const match = this.matchOpener(this.buffer.slice(lt), final);
      if (match.type === 'none') {
        searchFrom = lt + 1;
        continue;
      }
      if (match.type === 'partial') {
        this.emitTextHoldingFence(out, this.buffer.slice(0, lt), false);
        this.buffer = this.buffer.slice(lt);
        return false;
      }
      const before = this.buffer.slice(0, lt);
      if (match.type === 'discard') {
        this.emitText(out, this.heldFence + before);
        this.heldFence = '';
        this.mode = 'discard';
        this.buffer = '';
        return false;
      }
      if (match.type === 'strip') {
        this.emitText(out, this.heldFence + before);
        this.heldFence = '';
        this.buffer = this.buffer.slice(lt + match.length);
        return true;
      }
      // A fence line right before a call wraps the call; drop it.
      let lead = this.heldFence + before;
      this.heldFence = '';
      const fence = /(?:^|\n)[ \t]*```[\w+.-]*[ \t]*\r?\n?[ \t]*$/.exec(lead);
      if (fence) lead = lead.slice(0, fence.index + (lead[fence.index] === '\n' ? 1 : 0));
      this.emitText(out, lead);
      this.block = match.block;
      this.mode = 'block';
      this.buffer = this.buffer.slice(lt + match.length);
      return true;
    }
  }

  private matchOpener(s: string, final: boolean): OpenerMatch {
    if (TOOL_RESULT.test(s)) return { type: 'discard' };
    const strip = STRIP_TAG.exec(s);
    if (strip) return { type: 'strip', length: strip[0].length };
    const toolCall = TOOL_CALL_OPEN.exec(s);
    if (toolCall) {
      const attrs = toolCall[1] ?? '';
      return {
        type: 'block',
        length: toolCall[0].length,
        block: {
          kind: 'tool_call',
          name: NAME_ATTR.exec(attrs)?.[1],
          tag: 'tool_call',
          opener: toolCall[0],
        },
      };
    }
    const fn = FUNCTION_OPEN.exec(s);
    if (fn) {
      return {
        type: 'block',
        length: fn[0].length,
        block: { kind: 'function', name: fn[1], tag: 'function', opener: fn[0] },
      };
    }
    for (const { tag, name } of this.toolTags) {
      if (s.startsWith(tag)) {
        return {
          type: 'block',
          length: tag.length,
          block: { kind: 'named', name, tag: tag.slice(1, -1), opener: tag },
        };
      }
    }
    if (final) return { type: 'none' };
    // Could this still become an opener once more text arrives?
    const prefixes = [
      '<tool_call',
      '<tool-call',
      '<toolcall',
      '<tool_result',
      '<function=',
      '</tool_call',
    ];
    const lower = s.toLowerCase();
    if (
      prefixes.some((p) => p.startsWith(lower) || (lower.startsWith(p) && !lower.includes('>')))
    ) {
      return { type: 'partial' };
    }
    if (/^<function=[^>]*$/.test(s)) return { type: 'partial' };
    if (this.toolTags.some(({ tag }) => tag.startsWith(s))) return { type: 'partial' };
    return { type: 'none' };
  }

  /** Returns false when more input is needed. */
  private consumeBlock(out: ChatEvent[], final: boolean): boolean {
    const block = this.block!;
    const end = this.findBlockEnd(block, final);
    // No closer yet: wait for more input, or let end() finish the unclosed block.
    if (end === undefined) return false;
    this.finishBlock(out, this.buffer.slice(0, end.index), block);
    this.buffer = this.buffer.slice(end.index + end.length);
    this.mode = 'text';
    this.block = undefined;
    return true;
  }

  private findBlockEnd(
    block: OpenBlock,
    final: boolean,
  ): { index: number; length: number } | undefined {
    const text = this.buffer;
    const closers: Array<{ index: number; length: number }> = [];
    const closeRe =
      block.kind === 'tool_call'
        ? /<\/tool[_-]?call>|<tool[_-]?call(?=[\s>])/gi
        : block.kind === 'function'
          ? /<\/function>(?:\s*<\/tool[_-]?call>)?/g
          : new RegExp(`</${block.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}>`, 'g');
    for (let m = closeRe.exec(text); m; m = closeRe.exec(text)) {
      // A new opener ends the previous (unclosed) call without being consumed.
      const consumes = !/^<tool/i.test(m[0]) || m[0].startsWith('</');
      closers.push({ index: m.index, length: consumes ? m[0].length : 0 });
    }
    const spec = block.name ? resolveToolName(block.name, this.tools) : undefined;
    for (const closer of closers) {
      const inside = this.insideOpenParam(text, closer.index, spec);
      if (inside === 'no') return closer;
      if (inside === 'unknown' && !final) return undefined;
      if (inside === 'unknown' && final) return closer;
    }
    return undefined;
  }

  /**
   * Is position `at` inside the value of a parameter whose closer comes later?
   * 'unknown' means a parameter is open and its closer has not arrived yet.
   */
  private insideOpenParam(
    text: string,
    at: number,
    spec: ToolSpec | undefined,
  ): 'yes' | 'no' | 'unknown' {
    const known = paramNameSet(spec);
    if (known.size === 0) return 'no';
    let pos = 0;
    for (;;) {
      const opener = nextKnownOpener(text, pos, known);
      if (opener === undefined || opener >= at) return 'no';
      TAG_OPEN.lastIndex = opener;
      const m = TAG_OPEN.exec(text)!;
      const closer = `</${m[1]!}>`;
      const close = text.indexOf(closer, opener + m[0].length);
      if (close === -1) return 'unknown';
      if (close > at) return 'yes';
      pos = close + closer.length;
    }
  }

  private finishBlock(out: ChatEvent[], body: string, block: OpenBlock): void {
    this.justClosedBlock = true;
    const outcome = parseBlock(block, body, this.tools);
    out.push(this.outcomeEvent(outcome, `${block.opener}${body}`));
  }

  private outcomeEvent(outcome: Outcome, raw: string): ChatEvent {
    this.sawCall = true;
    if (outcome.ok) {
      return {
        type: 'tool_call',
        call: { id: newToolCallId(), name: outcome.name, arguments: outcome.arguments },
      };
    }
    return { type: 'tool_call_error', raw: raw.slice(0, 2000), error: outcome.error };
  }

  /** Emit text, holding back a trailing line that may be a code fence wrapping a call. */
  private emitTextHoldingFence(out: ChatEvent[], text: string, final: boolean): void {
    const combined = this.heldFence + text;
    this.heldFence = '';
    if (final) {
      this.emitText(out, combined);
      return;
    }
    const fence = FENCE_LINE.exec(combined);
    if (fence) {
      const start = combined.length - fence[1]!.length;
      this.emitText(out, combined.slice(0, start));
      this.heldFence = combined.slice(start);
    } else {
      this.emitText(out, combined);
    }
  }

  private emitText(out: ChatEvent[], text: string, flush = false): void {
    let t = text;
    if (this.justClosedBlock) {
      // Hold whitespace after a call until we know whether a closing fence
      // ("```") follows, so the result does not depend on chunk boundaries.
      t = this.postBlockSpace + t;
      if (t.trim().length === 0 && !flush) {
        this.postBlockSpace = t;
        return;
      }
      this.postBlockSpace = '';
      this.justClosedBlock = false;
      const closing = /^\s*```[ \t]*(?:\r?\n|$)/.exec(t);
      if (closing) t = t.slice(closing[0].length);
    }
    if (t.length === 0) return;
    this.allText += t;
    out.push({ type: 'text', delta: t });
  }
}
