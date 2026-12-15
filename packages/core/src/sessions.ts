import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Message } from './model.js';

/**
 * Saved conversations (`anvil --continue`, `anvil --resume`), in one SQLite
 * file under ~/.anvil. node:sqlite is built into Node 22.13+, so there is no
 * native module to compile (DECISIONS.md D-003).
 *
 * The system prompt is not stored: it is rebuilt on resume, so edits to
 * ANVIL.md and prompt upgrades apply to resumed sessions too.
 */

export interface SessionSummary {
  id: string;
  project: string;
  title: string;
  model: string;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
}

export interface SavedCheckpoint {
  turn: number;
  prompt: string;
  checkpointId: string;
  label: string;
  createdAt: Date;
}

export interface SavedSession extends SessionSummary {
  messages: Message[];
  checkpoints: SavedCheckpoint[];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  title TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_by_project ON sessions(project, updated_at);
CREATE TABLE IF NOT EXISTS messages (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  message TEXT NOT NULL,
  PRIMARY KEY (session_id, seq)
);
CREATE TABLE IF NOT EXISTS checkpoints (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  turn INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  checkpoint_id TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, seq)
);
`;

const SCHEMA_VERSION = 1;

/** Load node:sqlite without its one-time ExperimentalWarning on stderr. */
async function loadSqlite(): Promise<typeof import('node:sqlite')> {
  const original = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const text = typeof warning === 'string' ? warning : warning.message;
    if (/SQLite is an experimental feature/.test(text)) return;
    (original as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return await import('node:sqlite');
  } finally {
    process.emitWarning = original;
  }
}

export function newSessionId(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${stamp}-${randomBytes(3).toString('hex')}`;
}

interface SessionRow {
  id: string;
  project: string;
  title: string;
  model: string;
  created_at: number;
  updated_at: number;
  message_count: number;
}

function toSummary(row: SessionRow): SessionSummary {
  return {
    id: row.id,
    project: row.project,
    title: row.title,
    model: row.model,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    messageCount: row.message_count,
  };
}

const SUMMARY_SELECT = `
  SELECT s.*, (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count
  FROM sessions s`;

export class SessionStore {
  private constructor(private readonly db: DatabaseSync) {}

  static async open(path: string): Promise<SessionStore> {
    const { DatabaseSync } = await loadSqlite();
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    db.exec(SCHEMA);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    return new SessionStore(db);
  }

  close(): void {
    this.db.close();
  }

  /**
   * Create or update a session with its full history (minus the system
   * prompt). Histories are small, so the whole thing is rewritten each turn:
   * simpler than diffing, and /clear or compaction can rewrite history freely.
   */
  save(session: {
    id: string;
    project: string;
    title: string;
    model: string;
    messages: readonly Message[];
    checkpoints?: readonly SavedCheckpoint[];
  }): void {
    const now = Date.now();
    const messages = session.messages.filter((m) => m.role !== 'system');
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO sessions (id, project, title, model, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, model = excluded.model,
             updated_at = excluded.updated_at`,
        )
        .run(session.id, session.project, session.title, session.model, now, now);
      this.db.prepare('DELETE FROM messages WHERE session_id = ?').run(session.id);
      const insert = this.db.prepare(
        'INSERT INTO messages (session_id, seq, message) VALUES (?, ?, ?)',
      );
      messages.forEach((m, i) => insert.run(session.id, i, JSON.stringify(m)));
      this.db.prepare('DELETE FROM checkpoints WHERE session_id = ?').run(session.id);
      const insertCp = this.db.prepare(
        `INSERT INTO checkpoints (session_id, seq, turn, prompt, checkpoint_id, label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      (session.checkpoints ?? []).forEach((c, i) =>
        insertCp.run(
          session.id,
          i,
          c.turn,
          c.prompt,
          c.checkpointId,
          c.label,
          c.createdAt.getTime(),
        ),
      );
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Most recent first. */
  list(project: string, limit = 20): SessionSummary[] {
    const rows = this.db
      .prepare(`${SUMMARY_SELECT} WHERE s.project = ? ORDER BY s.updated_at DESC LIMIT ?`)
      .all(project, limit) as unknown as SessionRow[];
    return rows.map(toSummary);
  }

  latest(project: string): SessionSummary | undefined {
    return this.list(project, 1)[0];
  }

  /** Load by full id or a unique prefix of one. */
  load(idOrPrefix: string): SavedSession | undefined {
    const rows = this.db
      .prepare(`${SUMMARY_SELECT} WHERE s.id = ? OR s.id LIKE ? ORDER BY s.id = ? DESC LIMIT 2`)
      .all(
        idOrPrefix,
        `${idOrPrefix.replace(/[%_]/g, '')}%`,
        idOrPrefix,
      ) as unknown as SessionRow[];
    const row = rows[0];
    if (!row || (rows.length > 1 && row.id !== idOrPrefix)) return undefined;
    const messages = (
      this.db
        .prepare('SELECT message FROM messages WHERE session_id = ? ORDER BY seq')
        .all(row.id) as unknown as Array<{ message: string }>
    ).map((r) => JSON.parse(r.message) as Message);
    const checkpoints = (
      this.db
        .prepare('SELECT * FROM checkpoints WHERE session_id = ? ORDER BY seq')
        .all(row.id) as unknown as Array<{
        turn: number;
        prompt: string;
        checkpoint_id: string;
        label: string;
        created_at: number;
      }>
    ).map((c) => ({
      turn: c.turn,
      prompt: c.prompt,
      checkpointId: c.checkpoint_id,
      label: c.label,
      createdAt: new Date(c.created_at),
    }));
    return { ...toSummary(row), messages, checkpoints };
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  }
}

/** A session title from the first request: one line, at most 60 characters. */
export function sessionTitle(firstPrompt: string): string {
  const line = firstPrompt.trim().split('\n')[0]?.trim() ?? '';
  if (line === '') return '(untitled)';
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}
