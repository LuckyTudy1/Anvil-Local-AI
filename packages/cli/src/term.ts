import { styleText } from 'node:util';

/**
 * Plain-terminal styling for non-TUI output (subcommands, headless mode).
 * styleText respects NO_COLOR, FORCE_COLOR and whether the stream is a TTY.
 */
type Style = Parameters<typeof styleText>[0];

function style(format: Style, text: string, stream: NodeJS.WriteStream = process.stdout): string {
  return styleText(format, text, { stream });
}

export const fmt = {
  dim: (t: string) => style('dim', t),
  bold: (t: string) => style('bold', t),
  green: (t: string) => style('green', t),
  yellow: (t: string) => style('yellow', t),
  red: (t: string) => style('red', t),
  cyan: (t: string) => style('cyan', t),
  errDim: (t: string) => style('dim', t, process.stderr),
  errRed: (t: string) => style('red', t, process.stderr),
  errYellow: (t: string) => style('yellow', t, process.stderr),
  errGreen: (t: string) => style('green', t, process.stderr),
  errBold: (t: string) => style('bold', t, process.stderr),
};

export function out(text = ''): void {
  process.stdout.write(`${text}\n`);
}

export function err(text = ''): void {
  process.stderr.write(`${text}\n`);
}
