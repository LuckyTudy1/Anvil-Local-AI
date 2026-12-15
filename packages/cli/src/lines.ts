import { createInterface, type Interface } from 'node:readline';

/**
 * Line input that works the same for a terminal and for piped stdin.
 *
 * readline drops 'line' events that arrive while nobody is listening, so with
 * piped input any line read before the first question() (for example while
 * model detection runs) is lost. An async iterator created up front buffers
 * them instead.
 */
export interface LineReader {
  readonly interactive: boolean;
  readonly rl: Interface;
  /** Next line, or undefined at end of input. The prompt is shown only in a terminal. */
  next(prompt: string): Promise<string | undefined>;
  close(): void;
}

export function createLineReader(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): LineReader {
  const interactive = (input as { isTTY?: boolean }).isTTY === true;
  const rl = createInterface({ input, output, terminal: interactive });
  const iterator = rl[Symbol.asyncIterator]();
  return {
    interactive,
    rl,
    async next(prompt) {
      if (interactive) {
        rl.setPrompt(prompt);
        rl.prompt();
      }
      const result = await iterator.next();
      return result.done ? undefined : result.value;
    },
    close: () => rl.close(),
  };
}
