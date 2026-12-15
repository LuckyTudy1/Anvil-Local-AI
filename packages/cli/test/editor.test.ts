import type { Key } from 'ink';
import { describe, expect, it } from 'vitest';
import { applyKey, EMPTY, History, type EditorState } from '../src/ui/editor.js';

const NO_KEY: Key = {
  upArrow: false,
  downArrow: false,
  leftArrow: false,
  rightArrow: false,
  pageDown: false,
  pageUp: false,
  home: false,
  end: false,
  return: false,
  escape: false,
  ctrl: false,
  shift: false,
  tab: false,
  backspace: false,
  delete: false,
  meta: false,
  super: false,
  hyper: false,
  capsLock: false,
  numLock: false,
};

function type(state: EditorState, input: string, key: Partial<Key> = {}) {
  return applyKey(state, input, { ...NO_KEY, ...key });
}

function typeAll(text: string): EditorState {
  return type(EMPTY, text).state;
}

describe('line editor', () => {
  it('inserts text at the cursor and normalises pasted line breaks', () => {
    let s = typeAll('helo');
    s = type(s, '', { leftArrow: true }).state;
    s = type(s, 'l').state;
    expect(s).toEqual({ text: 'hello', cursor: 4 });
    expect(type(EMPTY, 'a\r\nb\rc\td').state.text).toBe('a\nb\nc  d');
  });

  it('submits on Enter, but a trailing backslash inserts a newline', () => {
    expect(type(typeAll('go'), '', { return: true }).action).toBe('submit');
    const multi = type(typeAll('line one\\'), '', { return: true });
    expect(multi.action).toBeUndefined();
    expect(multi.state).toEqual({ text: 'line one\n', cursor: 9 });
  });

  it('supports readline-style editing keys', () => {
    const s = typeAll('npm run test');
    expect(type(s, '', { backspace: true }).state.text).toBe('npm run tes');
    expect(type(s, 'w', { ctrl: true }).state).toEqual({ text: 'npm run ', cursor: 8 });
    expect(type(s, 'u', { ctrl: true }).state).toEqual({ text: '', cursor: 0 });
    const home = type(s, 'a', { ctrl: true }).state;
    expect(home.cursor).toBe(0);
    expect(type(home, 'k', { ctrl: true }).state.text).toBe('');
    expect(type(home, '', { delete: true }).state.text).toBe('pm run test');
    expect(type(s, '', { leftArrow: true, ctrl: true }).state.cursor).toBe(8);
  });

  it('reports EOF only on an empty line and ignores unknown control keys', () => {
    expect(type(EMPTY, 'd', { ctrl: true }).action).toBe('eof');
    expect(type(typeAll('x'), 'd', { ctrl: true }).action).toBeUndefined();
    expect(type(EMPTY, 'z', { ctrl: true }).action).toBe('ignored');
    expect(type(EMPTY, '', { escape: true }).action).toBe('ignored');
  });

  it('moves between lines of multi-line input before falling back to history', () => {
    const s: EditorState = { text: 'first\nsecond', cursor: 9 };
    expect(type(s, '', { upArrow: true }).state.cursor).toBe(3);
    expect(type(s, '', { downArrow: true }).action).toBe('history-next');
    expect(type({ text: 'first\nsecond', cursor: 2 }, '', { upArrow: true }).action).toBe(
      'history-prev',
    );
  });
});

describe('History', () => {
  it('walks back and forth and restores the draft', () => {
    const h = new History();
    h.push('one');
    h.push('two');
    h.push('two'); // no duplicate
    expect(h.prev('draft')).toBe('two');
    expect(h.prev('two')).toBe('one');
    expect(h.prev('one')).toBeUndefined();
    expect(h.next()).toBe('two');
    expect(h.next()).toBe('draft');
    expect(h.next()).toBeUndefined();
  });
});
