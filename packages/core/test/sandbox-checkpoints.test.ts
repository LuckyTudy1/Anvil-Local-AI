import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { CheckpointStore, Sandbox, SandboxError } from '../src/index.js';

let base: string;
let root: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'anvil-sandbox-'));
  root = join(base, 'project');
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src', 'a.ts'), 'a');
});

describe('Sandbox', () => {
  it('resolves relative and absolute paths inside the project', async () => {
    const sandbox = await Sandbox.create(root);
    expect(await sandbox.resolve('src/a.ts', 'read')).toBe(join(sandbox.root, 'src', 'a.ts'));
    expect(await sandbox.resolve(join(sandbox.root, 'src/new.ts'), 'write')).toBe(
      join(sandbox.root, 'src', 'new.ts'),
    );
    expect(await sandbox.resolve('new/deep/file.ts', 'write')).toBe(
      join(sandbox.root, 'new', 'deep', 'file.ts'),
    );
    expect(sandbox.relative(join(sandbox.root, 'src', 'a.ts'))).toBe('src/a.ts');
  });

  it.each(['../outside.txt', '/etc/passwd', 'src/../../x', ''])('rejects %j', async (path) => {
    const sandbox = await Sandbox.create(root);
    await expect(sandbox.resolve(path, 'read')).rejects.toBeInstanceOf(SandboxError);
  });

  it('rejects symlinks that point outside the project', async () => {
    await writeFile(join(base, 'secret.txt'), 'secret');
    await symlink(join(base, 'secret.txt'), join(root, 'link.txt'));
    await symlink(base, join(root, 'linkdir'));
    const sandbox = await Sandbox.create(root);
    await expect(sandbox.resolve('link.txt', 'read')).rejects.toThrow(/outside the project/);
    await expect(sandbox.resolve('linkdir/secret.txt', 'read')).rejects.toThrow(
      /outside the project/,
    );
    await expect(sandbox.resolve('linkdir/new.txt', 'write')).rejects.toThrow(
      /outside the project/,
    );
  });

  it('allows symlinks that stay inside the project', async () => {
    await symlink(join(root, 'src'), join(root, 'alias'));
    const sandbox = await Sandbox.create(root);
    expect(await sandbox.resolve('alias/a.ts', 'read')).toBe(join(sandbox.root, 'src', 'a.ts'));
  });

  it('refuses writes into .git and .anvil but allows reading them', async () => {
    await mkdir(join(root, '.git'));
    await writeFile(join(root, '.git', 'config'), '');
    const sandbox = await Sandbox.create(root);
    await expect(sandbox.resolve('.git/config', 'write')).rejects.toThrow(/\.git/);
    await expect(sandbox.resolve('.anvil/config.toml', 'write')).rejects.toThrow(/\.anvil/);
    await expect(sandbox.resolve('.git/config', 'read')).resolves.toBeTruthy();
  });
});

describe('CheckpointStore', () => {
  const store = () => new CheckpointStore(root, join(base, 'shadow.git'));

  it('restores modified, deleted and created files', async () => {
    const checkpoints = store();
    await writeFile(join(root, 'keep.txt'), 'original');
    const before = await checkpoints.create('before turn 1');

    await writeFile(join(root, 'keep.txt'), 'changed');
    await rm(join(root, 'src', 'a.ts'));
    await writeFile(join(root, 'created.txt'), 'new');
    expect((await checkpoints.changedSince(before.id)).sort()).toEqual([
      'created.txt',
      'keep.txt',
      'src/a.ts',
    ]);

    await checkpoints.restore(before.id);
    expect(await readFile(join(root, 'keep.txt'), 'utf8')).toBe('original');
    expect(await readFile(join(root, 'src', 'a.ts'), 'utf8')).toBe('a');
    await expect(readFile(join(root, 'created.txt'), 'utf8')).rejects.toThrow();
  });

  it('can undo a restore', async () => {
    const checkpoints = store();
    const first = await checkpoints.create('one');
    await writeFile(join(root, 'later.txt'), 'later');
    const safety = await checkpoints.restore(first.id);
    await expect(readFile(join(root, 'later.txt'), 'utf8')).rejects.toThrow();
    await checkpoints.restore(safety.id);
    expect(await readFile(join(root, 'later.txt'), 'utf8')).toBe('later');
  });

  it('honours .gitignore and never touches ignored files', async () => {
    await writeFile(join(root, '.gitignore'), 'secret.env\n');
    await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });
    await writeFile(join(root, 'node_modules', 'pkg', 'index.js'), 'v1');
    const checkpoints = store();
    const cp = await checkpoints.create('cp');
    await writeFile(join(root, 'secret.env'), 'TOKEN=1');
    await writeFile(join(root, 'node_modules', 'pkg', 'index.js'), 'v2');
    expect(await checkpoints.changedSince(cp.id)).toEqual([]);
    await checkpoints.restore(cp.id);
    expect(await readFile(join(root, 'secret.env'), 'utf8')).toBe('TOKEN=1');
    expect(await readFile(join(root, 'node_modules', 'pkg', 'index.js'), 'utf8')).toBe('v2');
  });

  it('lists checkpoints newest first and leaves the project git repo alone', async () => {
    await mkdir(join(root, '.git'));
    const checkpoints = store();
    await checkpoints.create('first');
    await checkpoints.create('second');
    const list = await checkpoints.list();
    expect(list.map((c) => c.label)).toEqual(['second', 'first']);
    expect(list[0]!.createdAt).toBeInstanceOf(Date);
  });
});
