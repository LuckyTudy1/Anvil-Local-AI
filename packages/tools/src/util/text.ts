import { randomBytes } from 'node:crypto';
import { chmod, mkdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export { truncateMiddle } from '@anvil/core';

/** True if the buffer looks binary (a NUL byte in the first 8 KB). */
export function isBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 8192).includes(0);
}

export type Eol = '\n' | '\r\n';

export function detectEol(text: string): Eol {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

export function toLf(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export function fromLf(text: string, eol: Eol): string {
  return eol === '\n' ? text : text.replace(/\n/g, '\r\n');
}

/** Write via a temp file and rename, so a crash never leaves a half-written file. */
export async function writeFileAtomic(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString('hex')}.tmp`);
  let mode: number | undefined;
  try {
    mode = (await stat(path)).mode;
  } catch {
    mode = undefined;
  }
  await writeFile(tmp, content, 'utf8');
  if (mode !== undefined) await chmod(tmp, mode);
  await rename(tmp, path);
}

/** Comments that stand in for code the model did not bother to write out. */
const ELISION =
  /^[ \t]*(?:\/\/|#|--|;|\/\*|<!--|\{\/\*)[ \t]*(?:\.\.\.|…|\[\.\.\.\]|(?:\.\.\.[ \t]*)?(?:rest of|the rest of|existing|remaining|unchanged|other|previous|same as before)\b[^\n]*\b(?:code|file|content|contents|methods|functions|implementation|logic|lines|imports|here|unchanged|before)\b)/im;

/** Returns the offending line if `text` contains an elision comment that `original` does not. */
export function findElision(text: string, original = ''): string | undefined {
  for (const line of text.split('\n')) {
    if (ELISION.test(line) && !original.includes(line.trim())) return line.trim();
  }
  return undefined;
}
