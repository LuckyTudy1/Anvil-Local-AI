import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newSessionId, sessionTitle, SessionStore, type Message } from '../src/index.js';

const history: Message[] = [
  { role: 'system', content: 'not stored' },
  { role: 'user', content: 'add a test' },
  {
    role: 'assistant',
    content: 'Reading.',
    toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a.ts' } }],
  },
  { role: 'tool', toolCallId: 'c1', name: 'read_file', content: '1\tx', isError: false },
  { role: 'assistant', content: 'Done.' },
];

async function store(): Promise<SessionStore> {
  const dir = await mkdtemp(join(tmpdir(), 'anvil-sessions-'));
  return SessionStore.open(join(dir, 'sub', 'sessions.db'));
}

describe('SessionStore', () => {
  it('saves and loads a session without the system prompt', async () => {
    const db = await store();
    const id = newSessionId();
    db.save({ id, project: '/p', title: 'add a test', model: 'm', messages: history });
    const loaded = db.load(id)!;
    expect(loaded.messages).toEqual(history.slice(1));
    expect(loaded).toMatchObject({
      id,
      project: '/p',
      title: 'add a test',
      model: 'm',
      messageCount: 4,
    });
    db.close();
  });

  it('rewrites history and checkpoints on every save', async () => {
    const db = await store();
    const created = new Date('2026-01-01T00:00:00Z');
    db.save({
      id: 's1',
      project: '/p',
      title: 't',
      model: 'm',
      messages: history,
      checkpoints: [
        { turn: 1, prompt: 'add a test', checkpointId: 'abc', label: 'turn 1', createdAt: created },
      ],
    });
    db.save({ id: 's1', project: '/p', title: 't', model: 'm2', messages: history.slice(0, 2) });
    const loaded = db.load('s1')!;
    expect(loaded.messages).toHaveLength(1);
    expect(loaded.model).toBe('m2');
    expect(loaded.checkpoints).toEqual([]);

    db.save({
      id: 's1',
      project: '/p',
      title: 't',
      model: 'm',
      messages: history,
      checkpoints: [
        { turn: 1, prompt: 'add a test', checkpointId: 'abc', label: 'turn 1', createdAt: created },
      ],
    });
    expect(db.load('s1')!.checkpoints).toEqual([
      { turn: 1, prompt: 'add a test', checkpointId: 'abc', label: 'turn 1', createdAt: created },
    ]);
    db.close();
  });

  it('lists sessions per project, newest first, and resolves id prefixes', async () => {
    const db = await store();
    db.save({
      id: '20260101-aaa111',
      project: '/p',
      title: 'first',
      model: 'm',
      messages: history,
    });
    await new Promise((r) => setTimeout(r, 5));
    db.save({
      id: '20260101-aab222',
      project: '/p',
      title: 'second',
      model: 'm',
      messages: history,
    });
    db.save({
      id: '20260101-ccc333',
      project: '/other',
      title: 'elsewhere',
      model: 'm',
      messages: history,
    });
    expect(db.list('/p').map((s) => s.title)).toEqual(['second', 'first']);
    expect(db.latest('/p')!.id).toBe('20260101-aab222');
    expect(db.latest('/nowhere')).toBeUndefined();
    expect(db.load('20260101-ccc')!.title).toBe('elsewhere');
    expect(db.load('20260101-aa')).toBeUndefined(); // ambiguous
    expect(db.load('missing')).toBeUndefined();
    db.delete('20260101-ccc333');
    expect(db.load('20260101-ccc333')).toBeUndefined();
    db.close();
  });

  it('makes one-line titles', () => {
    expect(sessionTitle('  fix the bug\nin the parser')).toBe('fix the bug');
    expect(sessionTitle('x'.repeat(100))).toHaveLength(60);
    expect(sessionTitle('   ')).toBe('(untitled)');
  });
});
