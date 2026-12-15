import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, posix, win32 } from 'node:path';
import type { Config, ToolContext } from '@anvil/core';

/**
 * The Docker command sandbox (DECISIONS.md D-027). Each command runs in a
 * fresh `docker run --rm` container that sees only the project folder, with
 * no network unless the config allows it. `.git` and `.anvil` are mounted
 * read-only: a command that wrote a git hook or Anvil's own config would get
 * code run on this machine later, outside the container.
 */

export type ContainerSettings = Omit<Config['sandbox'], 'mode'>;

export interface ContainerTarget extends ContainerSettings {
  /** Real path of the project root on this machine. */
  root: string;
}

/** Environment every command gets, in or out of a container: non-interactive, plain output. */
export const COMMAND_ENV: Record<string, string> = {
  CI: '1',
  NO_COLOR: '1',
  FORCE_COLOR: '0',
  TERM: 'dumb',
  PAGER: 'cat',
  GIT_PAGER: 'cat',
  GIT_TERMINAL_PROMPT: '0',
};

/** Folders mounted read-only on top of the project mount. */
const READ_ONLY = ['.git', '.anvil'];

/** The container settings for a tool call, or undefined when commands run directly. */
export function containerFor(
  ctx: Pick<ToolContext, 'config' | 'root'>,
): ContainerTarget | undefined {
  const { mode, ...settings } = ctx.config.sandbox;
  return mode === 'docker' ? { ...settings, root: ctx.root } : undefined;
}

/**
 * Where the project appears in the container. On Linux and macOS it keeps
 * its own path, so paths in error messages mean the same inside and out; a
 * Windows path cannot be a Linux mount point, so there it is /workspace.
 */
export function containerPath(root: string, hostPath: string, platform = process.platform): string {
  if (platform !== 'win32') return hostPath;
  const rel = (platform === 'win32' ? win32 : posix)
    .relative(root, hostPath)
    .split(/[\\/]/)
    .filter(Boolean);
  return posix.join('/workspace', ...rel);
}

export interface DockerRunOptions {
  command: string;
  cwd: string;
  name: string;
  /** User and group to run as, so files the command creates belong to the user. */
  user?: { uid: number; gid: number };
  /** Read-only folders that exist; mounting a missing one would make Docker create it. */
  readOnly?: string[];
  platform?: NodeJS.Platform;
  /** Values for `env` names; a name that is not set is not passed. */
  hostEnv?: Record<string, string | undefined>;
}

/** Arguments for `docker run` that runs one shell command in the sandbox. */
export function dockerRunArgs(target: ContainerTarget, options: DockerRunOptions): string[] {
  const platform = options.platform ?? process.platform;
  const mount = containerPath(target.root, target.root, platform);
  const args = ['run', '--rm', '--init', '--name', options.name, '--label', 'anvil.sandbox=1'];
  if (!target.network) args.push('--network', 'none');
  args.push('--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '4096');
  if (target.memory !== undefined) args.push('--memory', target.memory);
  if (target.cpus !== undefined) args.push('--cpus', String(target.cpus));
  if (options.user) args.push('--user', `${options.user.uid}:${options.user.gid}`);
  // A user with no entry in the image's /etc/passwd has HOME=/, which is not writable.
  for (const [key, value] of Object.entries({ ...COMMAND_ENV, HOME: '/tmp' })) {
    args.push('--env', `${key}=${value}`);
  }
  const hostEnv = options.hostEnv ?? process.env;
  for (const name of target.env) {
    const value = hostEnv[name];
    if (value !== undefined) args.push('--env', `${name}=${value}`);
  }
  args.push('--volume', `${target.root}:${mount}`);
  const host = platform === 'win32' ? win32 : posix;
  for (const dir of options.readOnly ?? []) {
    args.push('--volume', `${host.join(target.root, dir)}:${posix.join(mount, dir)}:ro`);
  }
  args.push('--workdir', containerPath(target.root, options.cwd, platform));
  // bash when the image has it, as on the host; plain sh otherwise (alpine).
  args.push(
    target.image,
    'sh',
    '-c',
    'if command -v bash >/dev/null 2>&1; then exec bash -c "$1"; else exec sh -c "$1"; fi',
    'anvil',
    options.command,
  );
  return args;
}

/** How runShell starts a command in the sandbox, and how it stops one. */
export function containerLaunch(
  target: ContainerTarget,
  command: string,
  cwd: string,
): { file: string; args: string[]; stop: () => void } {
  const name = `anvil-${randomBytes(6).toString('hex')}`;
  const readOnly = READ_ONLY.filter((dir) => existsSync(join(target.root, dir)));
  const user =
    typeof process.getuid === 'function' && typeof process.getgid === 'function'
      ? { uid: process.getuid(), gid: process.getgid() }
      : undefined;
  return {
    file: target.command,
    args: dockerRunArgs(target, { command, cwd, name, readOnly, ...(user ? { user } : {}) }),
    // Killing the docker client does not stop the container; kill it by name.
    stop: () => {
      const child = spawn(target.command, ['kill', name], { stdio: 'ignore', windowsHide: true });
      child.on('error', () => {});
    },
  };
}

export interface ContainerCheck {
  ok: boolean;
  /** What is wrong, with what to do about it. */
  message: string;
}

function capture(
  file: string,
  args: string[],
  timeoutMs: number,
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '';
    child.stdout.on('data', (d: Buffer) => (output += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (output += d.toString('utf8')));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: 127, output: error.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output: output.trim() });
    });
  });
}

/** Check that the container CLI is installed and reaches its daemon. */
export async function checkContainerRuntime(cli: string): Promise<ContainerCheck> {
  const version = await capture(cli, ['version', '--format', '{{.Server.Version}}'], 15_000);
  if (version.code === 0) return { ok: true, message: `${cli} ${version.output}` };
  return {
    ok: false,
    message:
      version.code === 127
        ? `The command sandbox needs ${cli}, which was not found. Install Docker, or set sandbox.mode = "off".`
        : `The command sandbox cannot reach the ${cli} daemon: ${version.output.split('\n').at(-1) ?? ''}. Start Docker, or set sandbox.mode = "off".`,
  };
}

/**
 * Check that the container CLI reaches its daemon and that the image is
 * there, pulling it if not. Run before a session so the first command does
 * not spend its timeout on a download.
 */
export async function prepareContainer(
  settings: ContainerSettings,
  progress?: (line: string) => void,
): Promise<ContainerCheck> {
  const cli = settings.command;
  const runtime = await checkContainerRuntime(cli);
  if (!runtime.ok) return runtime;
  const inspect = await capture(
    cli,
    ['image', 'inspect', '--format', '{{.Id}}', settings.image],
    15_000,
  );
  if (inspect.code === 0) return { ok: true, message: `${settings.image} (${runtime.message})` };
  progress?.(`Pulling ${settings.image} for the command sandbox…`);
  const pull = await capture(cli, ['pull', settings.image], 15 * 60_000);
  if (pull.code !== 0) {
    return {
      ok: false,
      message: `Could not pull ${settings.image}: ${pull.output.split('\n').at(-1) ?? ''}. Check sandbox.image.`,
    };
  }
  return { ok: true, message: `${settings.image} (pulled; ${runtime.message})` };
}
