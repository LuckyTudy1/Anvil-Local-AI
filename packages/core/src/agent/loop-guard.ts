import type { ToolCall } from '../model.js';
import { stableStringify } from '../util/text.js';

/**
 * Detects an agent going round in circles (DESIGN.md §8).
 *
 * Two signals: the same tool call (name + canonical arguments) repeated, and
 * the same error coming back. A call fingerprint includes a counter of
 * successful writes, so re-reading a file after changing it is not a repeat.
 * At WARN_AT the model gets a corrective note; at STOP_AT the turn stops and
 * the user is asked for guidance.
 */

export const WARN_AT = 3;
export const STOP_AT = 5;

export type GuardVerdict =
  { action: 'ok' } | { action: 'warn'; note: string } | { action: 'stop'; reason: string };

function normalizeError(text: string): string {
  return text
    .toLowerCase()
    .replace(/\d+(\.\d+)?/g, 'N')
    .replace(/\s+/g, ' ')
    .slice(0, 400);
}

export class LoopGuard {
  private calls = new Map<string, number>();
  private errors = new Map<string, number>();
  private writeVersion = 0;

  /** Call after any action that changed files, so repeated reads are not flagged. */
  noteWrite(): void {
    this.writeVersion++;
  }

  checkCall(call: Pick<ToolCall, 'name' | 'arguments'>): GuardVerdict {
    const key = `${this.writeVersion}|${call.name}|${stableStringify(call.arguments)}`;
    const count = (this.calls.get(key) ?? 0) + 1;
    this.calls.set(key, count);
    if (count >= STOP_AT) {
      return {
        action: 'stop',
        reason: `called ${call.name} with the same arguments ${count} times without progress`,
      };
    }
    if (count >= WARN_AT) {
      return {
        action: 'warn',
        note: `You have called ${call.name} with exactly these arguments ${count} times and nothing has changed. Do not repeat it. Try a different approach, or explain what is blocking you.`,
      };
    }
    return { action: 'ok' };
  }

  checkError(errorText: string): GuardVerdict {
    const key = normalizeError(errorText);
    const count = (this.errors.get(key) ?? 0) + 1;
    this.errors.set(key, count);
    if (count >= STOP_AT) return { action: 'stop', reason: `got the same error ${count} times` };
    if (count >= WARN_AT) {
      return {
        action: 'warn',
        note: `This is the same error for the ${ordinal(count)} time. Repeating the same fix will not work. Re-read the relevant code and try a different fix.`,
      };
    }
    return { action: 'ok' };
  }
}

/** 3 → "3rd", 11 → "11th", 22 → "22nd". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}
