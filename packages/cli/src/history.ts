import {
  newSessionId,
  sessionTitle,
  type Agent,
  type SavedCheckpoint,
  type SavedSession,
  type SessionStore,
  type TurnCheckpoint,
} from '@anvil/core';

/** Strips what Anvil prepends to a prompt: "[Note: …]" lines (e.g. after /undo) and the plan-mode note. */
function withoutNotes(text: string): string {
  return text.replace(/^\[Plan mode: [^\n]*\]\n\n/, '').replace(/^(\[Note: [^\n]*\]\n)+\n?/, '');
}

export function toSavedCheckpoints(checkpoints: readonly TurnCheckpoint[]): SavedCheckpoint[] {
  return checkpoints.map((c) => ({
    turn: c.turn,
    prompt: c.prompt,
    checkpointId: c.checkpoint.id,
    label: c.checkpoint.label,
    createdAt: c.checkpoint.createdAt,
  }));
}

export function fromSavedCheckpoints(saved: readonly SavedCheckpoint[]): TurnCheckpoint[] {
  return saved.map((c) => ({
    turn: c.turn,
    prompt: c.prompt,
    checkpoint: { id: c.checkpointId, label: c.label, createdAt: c.createdAt },
  }));
}

/** Saves the conversation after each turn, creating the session on first save. */
export class SessionRecorder {
  readonly id: string;
  private title: string | undefined;

  constructor(
    private readonly store: SessionStore,
    private readonly project: string,
    private readonly model: string,
    resumed?: SavedSession,
  ) {
    this.id = resumed?.id ?? newSessionId();
    this.title = resumed?.title;
  }

  /** Restore a saved session into a fresh agent. */
  static resume(agent: Agent, saved: SavedSession): void {
    agent.restore(saved.messages, fromSavedCheckpoints(saved.checkpoints));
  }

  save(agent: Agent): void {
    const firstUser = agent.messages.find((m) => m.role === 'user');
    if (!firstUser) return; // nothing worth saving yet
    this.title ??= sessionTitle(withoutNotes(firstUser.content));
    this.store.save({
      id: this.id,
      project: this.project,
      title: this.title,
      model: this.model,
      messages: agent.messages,
      checkpoints: toSavedCheckpoints(agent.turnCheckpoints),
    });
  }
}
