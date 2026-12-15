import type { Message, ToolSpec } from '../model.js';

/**
 * Token estimation (D-012). Exact counts would need each local model's own
 * tokenizer; budget decisions only need to be right to about 10%. The
 * estimate is characters / 3.5, rescaled by the ratio of the server's real
 * prompt token counts to our estimates whenever the server reports usage.
 */
export class TokenCounter {
  private ratio = 1;

  estimate(text: string): number {
    return Math.ceil((text.length / 3.5) * this.ratio);
  }

  estimateMessages(messages: readonly Message[]): number {
    let total = 0;
    for (const m of messages) {
      total += 4 + this.estimate(m.content);
      if (m.role === 'assistant' && m.toolCalls) {
        for (const call of m.toolCalls) total += 8 + this.estimate(JSON.stringify(call.arguments));
      }
    }
    return total;
  }

  estimateTools(tools: readonly ToolSpec[]): number {
    return tools.reduce(
      (sum, t) => sum + this.estimate(t.description + JSON.stringify(t.parameters)) + 20,
      0,
    );
  }

  /** Learn from a server-reported prompt size. Smoothed so one odd report does not swing it. */
  calibrate(estimatedTokens: number, actualTokens: number): void {
    if (estimatedTokens <= 0 || actualTokens <= 0) return;
    const raw = estimatedTokens / this.ratio;
    const observed = actualTokens / raw;
    if (observed < 0.3 || observed > 3) return; // implausible: ignore
    this.ratio = this.ratio * 0.7 + observed * 0.3;
  }
}
