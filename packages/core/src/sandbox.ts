import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { BRAND } from './brand.js';

/**
 * Confines file access to the project root (DESIGN.md §9).
 *
 * A path is resolved against the root, then the nearest existing ancestor is
 * realpath-ed so a symlink inside the project cannot point outside it. The
 * check is on the real path, not the string. Writes into `.git` (the user's
 * history) and `.anvil` (Anvil's own project config, which could otherwise be
 * edited to grant the agent more permissions) are refused.
 */

export class SandboxError extends Error {
  override readonly name = 'SandboxError';
}

export type AccessMode = 'read' | 'write';

const PROTECTED_DIRS = ['.git', BRAND.dirName];

function isInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

async function realpathOfNearestExisting(path: string): Promise<string> {
  let current = path;
  const tail: string[] = [];
  for (;;) {
    try {
      const real = await realpath(current);
      return tail.length > 0 ? join(real, ...tail.reverse()) : real;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
      const parent = dirname(current);
      if (parent === current) return path;
      tail.push(current.slice(parent.length).replace(/^[\\/]+/, ''));
      current = parent;
    }
  }
}

export class Sandbox {
  private constructor(
    /** Real path of the project root. */
    readonly root: string,
  ) {}

  static async create(root: string): Promise<Sandbox> {
    return new Sandbox(await realpath(resolve(root)));
  }

  /**
   * Resolve a user- or model-supplied path to an absolute real path inside the
   * project, or throw a SandboxError whose message is safe to show the model.
   */
  async resolve(input: string, mode: AccessMode): Promise<string> {
    const trimmed = input.trim();
    if (trimmed.length === 0) throw new SandboxError('The path is empty.');
    if (trimmed.includes('\0')) throw new SandboxError('The path contains a NUL byte.');
    const lexical = normalize(isAbsolute(trimmed) ? trimmed : join(this.root, trimmed));
    const real = await realpathOfNearestExisting(lexical);

    // A symlink as the final component: check where it points, too.
    try {
      const stats = await lstat(lexical);
      if (stats.isSymbolicLink() && !isInside(this.root, await realpath(lexical))) {
        throw new SandboxError(`${input} is a symlink to a location outside the project.`);
      }
    } catch (error) {
      if (error instanceof SandboxError) throw error;
    }

    if (!isInside(this.root, real)) {
      throw new SandboxError(
        `${input} is outside the project folder. Only files inside ${this.root} can be accessed.`,
      );
    }
    if (mode === 'write') {
      const parts = relative(this.root, real).split(sep);
      const blocked = PROTECTED_DIRS.find((dir) => parts.includes(dir));
      if (blocked !== undefined) {
        throw new SandboxError(`Writing inside ${blocked}/ is not allowed.`);
      }
    }
    return real;
  }

  /** Project-relative path with forward slashes, for display and for the model. */
  relative(absolute: string): string {
    const rel = relative(this.root, absolute);
    return rel === '' ? '.' : rel.split(sep).join('/');
  }
}
