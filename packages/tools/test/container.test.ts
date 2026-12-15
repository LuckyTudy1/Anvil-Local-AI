import { spawnSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigSchema } from '@anvil/core';
import { describe, expect, it } from 'vitest';
import { containerPath, dockerRunArgs, type ContainerTarget } from '../src/container.js';
import { runCommandTool } from '../src/run_command.js';
import { call, project } from './helpers.js';

const target: ContainerTarget = {
  root: '/home/me/app',
  image: 'node:22-bookworm',
  network: false,
  env: [],
  command: 'docker',
};

describe('dockerRunArgs', () => {
  it('runs a throwaway container with no network that sees only the project', () => {
    const args = dockerRunArgs(target, {
      command: 'npm test',
      cwd: '/home/me/app',
      name: 'anvil-abc',
      user: { uid: 1000, gid: 1000 },
      readOnly: ['.git'],
      hostEnv: {},
      platform: 'linux',
    });
    expect(args.slice(0, 5)).toEqual(['run', '--rm', '--init', '--name', 'anvil-abc']);
    expect(args.join(' ')).toContain('--network none');
    expect(args.join(' ')).toContain('--cap-drop ALL');
    expect(args.join(' ')).toContain('--user 1000:1000');
    expect(args.join(' ')).toContain('--volume /home/me/app:/home/me/app ');
    expect(args.join(' ')).toContain('--volume /home/me/app/.git:/home/me/app/.git:ro');
    expect(args.join(' ')).toContain('--workdir /home/me/app');
    expect(args.join(' ')).toContain('--env HOME=/tmp');
    expect(args.at(-1)).toBe('npm test');
    expect(args.indexOf('node:22-bookworm')).toBeLessThan(args.indexOf('npm test'));
  });

  it('passes only the named environment variables that are set', () => {
    const args = dockerRunArgs(
      { ...target, network: true, env: ['NPM_TOKEN', 'UNSET'], memory: '4g', cpus: 2 },
      {
        command: 'ls',
        cwd: '/home/me/app',
        name: 'n',
        hostEnv: { NPM_TOKEN: 't', OTHER: 'x' },
        platform: 'linux',
      },
    );
    const joined = args.join(' ');
    expect(joined).toContain('--env NPM_TOKEN=t');
    expect(joined).not.toContain('UNSET');
    expect(joined).not.toContain('OTHER');
    expect(joined).not.toContain('--network');
    expect(joined).toContain('--memory 4g --cpus 2');
  });

  it('mounts a Windows project at /workspace', () => {
    expect(containerPath('C:\\app', 'C:\\app', 'win32')).toBe('/workspace');
    expect(containerPath('C:\\app', 'C:\\app\\src\\x', 'win32')).toBe('/workspace/src/x');
    const args = dockerRunArgs(
      { ...target, root: 'C:\\app' },
      { command: 'ls', cwd: 'C:\\app', name: 'n', readOnly: ['.git'], platform: 'win32' },
    );
    expect(args.join(' ')).toContain(
      '--volume C:\\app:/workspace --volume C:\\app\\.git:/workspace/.git:ro',
    );
    expect(containerPath('/a', '/a/b', 'linux')).toBe('/a/b');
  });
});

describe('run_command with sandbox.mode = "off"', () => {
  it('says plainly that it runs on this machine', async () => {
    const { ctx } = await project();
    const prepared = await runCommandTool.prepare({ command: 'echo hi' }, ctx);
    expect('preview' in prepared && prepared.preview.title).toBe('Run: echo hi');
  });
});

/** Runs only where a Docker daemon is up and alpine:3.20 is already pulled. */
const dockerReady =
  spawnSync('docker', ['image', 'inspect', 'alpine:3.20'], { stdio: 'ignore' }).status === 0;

describe.skipIf(!dockerReady)('run_command in a Docker sandbox', () => {
  const sandboxed = ConfigSchema.parse({ sandbox: { mode: 'docker', image: 'alpine:3.20' } });

  it('runs in the project, without host secrets, network or write access to .git', async () => {
    process.env.ANVIL_TEST_SECRET = 'leak';
    const { root, ctx } = await project({ 'a.txt': 'x' }, { config: sandboxed });
    await mkdir(join(root, '.git'));
    const result = await call(
      runCommandTool,
      {
        command:
          'cat a.txt; echo "[$ANVIL_TEST_SECRET]"; echo made > b.txt; touch .git/hook 2>/dev/null || echo ro; wget -q -T 2 -O- http://example.com >/dev/null 2>&1 || echo offline',
      },
      ctx,
    );
    expect(result.isError).toBe(false);
    expect(result.content).toContain('x[]');
    expect(result.content).toContain('ro');
    expect(result.content).toContain('offline');
    expect(await readFile(join(root, 'b.txt'), 'utf8')).toBe('made\n');
  }, 30_000);

  it('stops the container on timeout', async () => {
    const { ctx } = await project({}, { config: sandboxed });
    const started = Date.now();
    const result = await call(runCommandTool, { command: 'sleep 30', timeout_seconds: 1 }, ctx);
    expect(result.content).toContain('timeout');
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 30_000);
});
