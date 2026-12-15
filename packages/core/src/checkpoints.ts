import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AnvilError } from './errors.js';

/**
 * File checkpoints in a shadow git repository (DESIGN.md §9, D-009).
 *
 * The repository lives outside the project (~/.anvil/checkpoints/<hash>) and
 * is driven with --git-dir/--work-tree, so it never touches the user's
 * branches, index, stash or history, and works in folders that are not git
 * repositories at all. The project's .gitignore files apply; a few heavy
 * directories are always excluded.
 *
 * Restoring uses `read-tree -u --reset`, which also deletes files that were
 * created after the checkpoint. Ignored files are never touched.
 */

const run = promisify(execFile);

export interface Checkpoint {
  id: string;
  label: string;
  createdAt: Date;
}

const ALWAYS_EXCLUDE = [
  'node_modules/',
  '.anvil/',
  '.venv/',
  'venv/',
  '__pycache__/',
  '.pytest_cache/',
  '.mypy_cache/',
  '.next/',
  '.nuxt/',
  '.svelte-kit/',
  '.turbo/',
  '.cache/',
  '.godot/',
  '*.log',
];

export function checkpointDirFor(home: string, projectRoot: string): string {
  const hash = createHash('sha256').update(projectRoot).digest('hex').slice(0, 16);
  return join(home, 'checkpoints', hash);
}

export class CheckpointStore {
  private ready: Promise<void> | undefined;

  constructor(
    readonly projectRoot: string,
    readonly gitDir: string,
  ) {}

  private async git(args: string[]): Promise<string> {
    const fullArgs = [
      `--git-dir=${this.gitDir}`,
      `--work-tree=${this.projectRoot}`,
      '-c',
      'user.name=Anvil',
      '-c',
      'user.email=anvil@localhost',
      '-c',
      'core.autocrlf=false',
      '-c',
      'core.safecrlf=false',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      ...args,
    ];
    for (let attempt = 0; ; attempt++) {
      try {
        const { stdout } = await run('git', fullArgs, {
          cwd: this.projectRoot,
          maxBuffer: 64 * 1024 * 1024,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
        });
        return stdout;
      } catch (error) {
        const raw = (error as { stderr?: unknown }).stderr;
        const stderr =
          typeof raw === 'string' ? raw : Buffer.isBuffer(raw) ? raw.toString('utf8') : '';
        // Another Anvil session may hold the index lock briefly.
        if (/index\.lock/.test(stderr) && attempt < 5) {
          await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
          continue;
        }
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new AnvilError('git is not installed, so checkpoints and /undo are unavailable.', {
            hint: 'Install git, or set checkpoints.enabled = false in your config.',
          });
        }
        throw new AnvilError(
          `Checkpoint git command failed: git ${args.join(' ')}\n${stderr.trim()}`,
        );
      }
    }
  }

  private init(): Promise<void> {
    this.ready ??= (async () => {
      await mkdir(this.gitDir, { recursive: true });
      try {
        await run('git', ['--git-dir', this.gitDir, 'rev-parse', '--git-dir']);
      } catch {
        await run('git', ['init', '--bare', '--quiet', this.gitDir]);
      }
      await mkdir(join(this.gitDir, 'info'), { recursive: true });
      await writeFile(join(this.gitDir, 'info', 'exclude'), `${ALWAYS_EXCLUDE.join('\n')}\n`);
      // A bare repo refuses work-tree commands unless told otherwise.
      await this.git(['config', 'core.bare', 'false']);
    })();
    return this.ready;
  }

  /** Snapshot the project as it is now. Always creates a checkpoint, even if nothing changed. */
  async create(label: string): Promise<Checkpoint> {
    await this.init();
    await this.git(['add', '--all', '.']);
    await this.git(['commit', '--quiet', '--allow-empty', '--no-verify', '-m', label]);
    const id = (await this.git(['rev-parse', 'HEAD'])).trim();
    return { id, label, createdAt: new Date() };
  }

  /** Newest first. */
  async list(limit = 50): Promise<Checkpoint[]> {
    await this.init();
    let output: string;
    try {
      output = await this.git(['log', `-${limit}`, '--format=%H%x00%at%x00%s']);
    } catch {
      return []; // no commits yet
    }
    return output
      .split('\n')
      .filter((line) => line.length > 0)
      .map((line) => {
        const [id = '', at = '0', label = ''] = line.split('\0');
        return { id, label, createdAt: new Date(Number(at) * 1000) };
      });
  }

  /** Files that differ between a checkpoint and the current project state. */
  async changedSince(id: string): Promise<string[]> {
    await this.init();
    await this.git(['add', '--all', '.']);
    const output = await this.git(['diff', '--cached', '--name-only', id]);
    return output.split('\n').filter((line) => line.length > 0);
  }

  /** Unified diff between a checkpoint and the current project state. */
  async diffSince(id: string): Promise<string> {
    await this.init();
    await this.git(['add', '--all', '.']);
    return this.git(['diff', '--cached', id]);
  }

  /**
   * Restore the project to a checkpoint. The current state is checkpointed
   * first (label "before restore"), so a restore can itself be undone.
   */
  async restore(id: string): Promise<Checkpoint> {
    const safety = await this.create(`before restore to ${id.slice(0, 8)}`);
    await this.git(['read-tree', '-u', '--reset', id]);
    return safety;
  }
}
