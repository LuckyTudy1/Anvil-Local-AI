import type { Key } from 'ink';

/**
 * Line-editing logic for the input box, kept pure so it can be tested
 * without a terminal. Supports the usual readline keys, multi-line input
 * (a trailing backslash before Enter inserts a newline) and pasted text.
 */

export interface EditorState {
  text: string;
  cursor: number;
}

export type EditorAction = 'submit' | 'history-prev' | 'history-next' | 'eof' | 'ignored';

export interface EditorResult {
  state: EditorState;
  action?: EditorAction;
}

export const EMPTY: EditorState = { text: '', cursor: 0 };

function insert(state: EditorState, value: string): EditorState {
  return {
    text: state.text.slice(0, state.cursor) + value + state.text.slice(state.cursor),
    cursor: state.cursor + value.length,
  };
}

function wordStart(text: string, from: number): number {
  let i = from;
  while (i > 0 && /\s/.test(text[i - 1]!)) i--;
  while (i > 0 && !/\s/.test(text[i - 1]!)) i--;
  return i;
}

function lineStart(text: string, cursor: number): number {
  return text.lastIndexOf('\n', cursor - 1) + 1;
}

function lineEnd(text: string, cursor: number): number {
  const end = text.indexOf('\n', cursor);
  return end === -1 ? text.length : end;
}

export function applyKey(state: EditorState, input: string, key: Key): EditorResult {
  const { text, cursor } = state;

  if (key.return) {
    if (cursor > 0 && text[cursor - 1] === '\\') {
      return { state: { text: `${text.slice(0, cursor - 1)}\n${text.slice(cursor)}`, cursor } };
    }
    return { state, action: 'submit' };
  }
  if (key.backspace) {
    if (cursor === 0) return { state };
    return { state: { text: text.slice(0, cursor - 1) + text.slice(cursor), cursor: cursor - 1 } };
  }
  if (key.delete) {
    return { state: { text: text.slice(0, cursor) + text.slice(cursor + 1), cursor } };
  }
  if (key.leftArrow) {
    const to = key.ctrl || key.meta ? wordStart(text, cursor) : Math.max(0, cursor - 1);
    return { state: { text, cursor: to } };
  }
  if (key.rightArrow) {
    return { state: { text, cursor: Math.min(text.length, cursor + 1) } };
  }
  if (key.upArrow) {
    if (!text.slice(0, cursor).includes('\n')) return { state, action: 'history-prev' };
    const start = lineStart(text, cursor);
    const prevStart = lineStart(text, start - 1);
    return { state: { text, cursor: Math.min(prevStart + (cursor - start), start - 1) } };
  }
  if (key.downArrow) {
    if (!text.slice(cursor).includes('\n')) return { state, action: 'history-next' };
    const start = lineStart(text, cursor);
    const nextStart = lineEnd(text, cursor) + 1;
    return {
      state: { text, cursor: Math.min(nextStart + (cursor - start), lineEnd(text, nextStart)) },
    };
  }
  if (key.home) return { state: { text, cursor: lineStart(text, cursor) } };
  if (key.end) return { state: { text, cursor: lineEnd(text, cursor) } };

  if (key.ctrl) {
    switch (input) {
      case 'a':
        return { state: { text, cursor: lineStart(text, cursor) } };
      case 'e':
        return { state: { text, cursor: lineEnd(text, cursor) } };
      case 'u':
        return { state: { text: text.slice(cursor), cursor: 0 } };
      case 'k':
        return { state: { text: text.slice(0, cursor), cursor } };
      case 'w': {
        const start = wordStart(text, cursor);
        return { state: { text: text.slice(0, start) + text.slice(cursor), cursor: start } };
      }
      case 'd':
        return text === ''
          ? { state, action: 'eof' }
          : { state: { text: text.slice(0, cursor) + text.slice(cursor + 1), cursor } };
      case 'j':
        return { state: insert(state, '\n') };
      default:
        return { state, action: 'ignored' };
    }
  }
  if (key.escape || key.tab || key.meta || key.pageUp || key.pageDown)
    return { state, action: 'ignored' };
  if (input === '') return { state, action: 'ignored' };

  // Typed or pasted text. Pasted line breaks arrive as \r.
  const clean = input.replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  return { state: insert(state, clean) };
}

/** Input history with a draft slot, like shell history. */
export class History {
  private readonly items: string[] = [];
  private index = 0;
  private draft = '';

  push(entry: string): void {
    if (entry.trim() !== '' && this.items.at(-1) !== entry) this.items.push(entry);
    this.index = this.items.length;
    this.draft = '';
  }

  prev(current: string): string | undefined {
    if (this.index === 0) return undefined;
    if (this.index === this.items.length) this.draft = current;
    this.index--;
    return this.items[this.index];
  }

  next(): string | undefined {
    if (this.index >= this.items.length) return undefined;
    this.index++;
    return this.index === this.items.length ? this.draft : this.items[this.index];
  }
}
