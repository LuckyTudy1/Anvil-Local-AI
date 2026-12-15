import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AgentEvent, Message } from '@anvil/core';

/**
 * `--trace <file>`: every agent event as one JSON line, plus the full message
 * history at the end of each turn. This is what you attach to a bug report
 * about model behaviour, and what the eval harness reads.
 */
export class Tracer {
  constructor(private readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
  }

  private write(record: Record<string, unknown>): void {
    appendFileSync(this.path, `${JSON.stringify({ time: new Date().toISOString(), ...record })}\n`);
  }

  event(event: AgentEvent): void {
    // Streaming deltas are noise in a trace; the history has the full text.
    if (event.type === 'text' || event.type === 'reasoning' || event.type === 'tool_output') return;
    this.write({ ...event });
  }

  turnEnd(messages: readonly Message[]): void {
    this.write({ type: 'history', messages });
  }
}
