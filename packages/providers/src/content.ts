import type { ChatEvent } from '@anvil/core';

/**
 * Post-processing of streamed assistant text. Servers hand us raw text that
 * may contain things that are not meant for the user's eyes as plain text:
 * `<think>` reasoning blocks and (in text tool mode, or when a server leaks
 * them) tool calls. A ContentProcessor turns text deltas into ChatEvents.
 */
export interface ContentProcessor {
  push(delta: string): ChatEvent[];
  /** Flush buffered text at end of stream. */
  end(): ChatEvent[];
}

/** Length of the longest suffix of `text` that is a proper prefix of `tag`. */
export function partialTagSuffix(text: string, tag: string): number {
  const max = Math.min(text.length, tag.length - 1);
  for (let len = max; len > 0; len--) {
    if (tag.startsWith(text.slice(text.length - len))) return len;
  }
  return 0;
}

const OPEN = '<think>';
const CLOSE = '</think>';

/**
 * Splits `<think>…</think>` blocks out of a text stream as `reasoning` events.
 * Tags may arrive split across chunks. A stray `</think>` with no opening tag
 * (some chat templates put the opening tag in the prompt) is dropped.
 * Non-reasoning text is passed to `next`, so stages compose.
 */
export class ThinkTagSplitter implements ContentProcessor {
  private inThink = false;
  private pending = '';

  constructor(private readonly next: ContentProcessor) {}

  push(delta: string): ChatEvent[] {
    this.pending += delta;
    const out: ChatEvent[] = [];
    for (;;) {
      if (this.inThink) {
        const idx = this.pending.indexOf(CLOSE);
        if (idx !== -1) {
          this.reason(out, this.pending.slice(0, idx));
          this.pending = this.pending.slice(idx + CLOSE.length);
          this.inThink = false;
          continue;
        }
        const hold = partialTagSuffix(this.pending, CLOSE);
        this.reason(out, this.pending.slice(0, this.pending.length - hold));
        this.pending = this.pending.slice(this.pending.length - hold);
        return out;
      }
      const open = this.pending.indexOf(OPEN);
      const stray = this.pending.indexOf(CLOSE);
      if (stray !== -1 && (open === -1 || stray < open)) {
        this.text(out, this.pending.slice(0, stray));
        this.pending = this.pending.slice(stray + CLOSE.length);
        continue;
      }
      if (open !== -1) {
        this.text(out, this.pending.slice(0, open));
        this.pending = this.pending.slice(open + OPEN.length);
        this.inThink = true;
        continue;
      }
      const hold = Math.max(
        partialTagSuffix(this.pending, OPEN),
        partialTagSuffix(this.pending, CLOSE),
      );
      this.text(out, this.pending.slice(0, this.pending.length - hold));
      this.pending = this.pending.slice(this.pending.length - hold);
      return out;
    }
  }

  end(): ChatEvent[] {
    const out: ChatEvent[] = [];
    if (this.inThink) this.reason(out, this.pending);
    else this.text(out, this.pending);
    this.pending = '';
    out.push(...this.next.end());
    return out;
  }

  private reason(out: ChatEvent[], text: string): void {
    if (text.length > 0) out.push({ type: 'reasoning', delta: text });
  }

  private text(out: ChatEvent[], text: string): void {
    if (text.length > 0) out.push(...this.next.push(text));
  }
}

/** Terminal stage: everything is user-visible text. */
export class PlainText implements ContentProcessor {
  push(delta: string): ChatEvent[] {
    return delta.length > 0 ? [{ type: 'text', delta }] : [];
  }
  end(): ChatEvent[] {
    return [];
  }
}
