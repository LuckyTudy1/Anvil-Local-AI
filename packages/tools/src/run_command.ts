import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { commandPermissionKey, defineTool, toolError } from '@anvil/core';
import { z } from 'zod';
import { truncateMiddle } from '@anvil/core';
import { COMMAND_ENV, containerFor, containerLaunch, type ContainerTarget } from './container.js';

/** Commands that start servers or watchers. They never exit, so they would just hit the timeout. */
const LONG_RUNNING: RegExp[] = [
  /\b(npm|pnpm|yarn|bun)\s+(run\s+)?(dev|start|serve|watch|preview)\b/,
  /(^|\s|&&|;)(npx\s+)?vite(\s+(dev|serve|preview))?\s*($|&&|;)/,
  /\bnext\s+(dev|start)\b/,
  /\bnodemon\b/,
  /\s--watch\b/,
  /\bpython3?\s+-m\s+http\.server\b/,
  /\b(flask\s+run|uvicorn|gunicorn|rails\s+s(erver)?|php\s+-S|hugo\s+server|jekyll\s+serve)\b/,
  /\btail\s+-f\b/,
  /\bdocker(-|\s+)compose\s+up\b(?!.*\s-d\b)/,
];

const KEEP_BYTES = 1024 * 1024;

interface Shell {
  file: string;
  args: (command: string) => string[];
  verbatim?: boolean;
}

function shellFor(): Shell {
  if (process.platform === 'win32') {
    // As Node's own `shell: true` does: quote the whole command and pass it
    // verbatim. Otherwise Node escapes inner quotes as \" , which cmd.exe
    // passes on literally, and `node --test "a/**/*.js"` matches nothing.
    return {
      file: process.env.ComSpec ?? 'cmd.exe',
      args: (c) => ['/d', '/s', '/c', `"${c}"`],
      verbatim: true,
    };
  }
  const file = existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
  return { file, args: (c) => ['-c', c] };
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGTERM');
      setTimeout(() => {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {
          // already gone
        }
      }, 2000).unref();
    }
  } catch {
    // already gone
  }
}

export interface CommandResult {
  exitCode: number | null;
  output: string;
  timedOut: boolean;
  aborted: boolean;
  durationMs: number;
}

/**
 * Run a shell command in `cwd`, streaming output, with a timeout and abort
 * support. With `container`, it runs in the Docker sandbox instead.
 */
export function runShell(
  command: string,
  options: {
    cwd: string;
    timeoutMs: number;
    signal: AbortSignal;
    onOutput?: (chunk: string) => void;
    container?: ContainerTarget | undefined;
  },
): Promise<CommandResult> {
  const started = performance.now();
  const launch = options.container
    ? containerLaunch(options.container, command, options.cwd)
    : undefined;
  const shell: Shell = launch ? { file: launch.file, args: () => launch.args } : shellFor();
  return new Promise((resolve) => {
    const child = spawn(shell.file, shell.args(command), {
      cwd: options.cwd,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: shell.verbatim ?? false,
      // Make tools non-interactive and their output plain.
      env: { ...process.env, ...COMMAND_ENV },
    });
    let head = '';
    let tail = '';
    let total = 0;
    const onData = (data: Buffer) => {
      const chunk = data.toString('utf8');
      options.onOutput?.(chunk);
      total += chunk.length;
      if (head.length < KEEP_BYTES) head += chunk;
      else tail = (tail + chunk).slice(-KEEP_BYTES);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    let timedOut = false;
    let aborted = false;
    const stop = () => {
      launch?.stop();
      killTree(child.pid);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, options.timeoutMs);
    const onAbort = () => {
      aborted = true;
      stop();
    };
    options.signal.addEventListener('abort', onAbort, { once: true });

    const finish = (exitCode: number | null) => {
      clearTimeout(timer);
      options.signal.removeEventListener('abort', onAbort);
      const dropped = total - head.length - tail.length;
      const output =
        dropped > 0 ? `${head}\n[... ${dropped} characters omitted ...]\n${tail}` : head + tail;
      resolve({ exitCode, output, timedOut, aborted, durationMs: performance.now() - started });
    };
    child.on('error', (error) => {
      head += `\n${error.message}`;
      if (launch)
        head += `\nThe command sandbox needs ${shell.file}. Install Docker, or set sandbox.mode = "off".`;
      finish(127);
    });
    child.on('close', (code) => finish(code));
  });
}

export const runCommandTool = defineTool({
  name: 'run_command',
  description:
    'Run a shell command in the project folder and get its output and exit code. Use it to build, run tests, run linters or run scripts. Do not start servers or watch mode: they never finish.',
  input: z.object({
    command: z.string().min(1).describe('The shell command line to run'),
    timeout_seconds: z
      .int()
      .min(1)
      .max(3600)
      .optional()
      .describe('Stop the command after this many seconds'),
  }),
  kind: 'exec',
  tier: 'core',
  example: { command: 'npm test' },
  argAliases: { cmd: 'command', shell: 'command', script: 'command', timeout: 'timeout_seconds' },
  nameAliases: ['execute_command', 'bash', 'shell', 'run', 'run_shell', 'terminal', 'exec'],
  async prepare(input, ctx) {
    const command = input.command.trim();
    if (LONG_RUNNING.some((re) => re.test(command))) {
      return toolError(
        'That looks like a dev server or watcher, which never exits, so it would only block until the timeout. Use a one-time command instead (a build, a test run, or a script that exits). If the user needs a server running, tell them the command to start it.',
      );
    }
    const timeoutMs = (input.timeout_seconds ?? ctx.config.tools.command_timeout) * 1000;
    const container = containerFor(ctx);
    return {
      preview: { title: `${container ? 'Run in container' : 'Run'}: ${command}`, command },
      permissionKey: `run_command:${commandPermissionKey(command)}`,
      // Commands can change files; checkpoint first so /undo covers them.
      writes: true,
      async run() {
        const result = await runShell(command, {
          cwd: ctx.root,
          timeoutMs,
          signal: ctx.signal,
          container,
          ...(ctx.onOutput ? { onOutput: ctx.onOutput } : {}),
        });
        const output = truncateMiddle(result.output.trimEnd(), ctx.resultBudgetChars);
        const status = result.aborted
          ? 'Stopped by the user.'
          : result.timedOut
            ? `Stopped after ${timeoutMs / 1000} seconds (timeout).`
            : `Exit code: ${result.exitCode}`;
        const seconds = (result.durationMs / 1000).toFixed(1);
        return {
          content: `${status}\n${output.length > 0 ? output : '(no output)'}`,
          isError: result.exitCode !== 0 || result.timedOut || result.aborted,
          summary: `${result.timedOut ? 'timeout' : `exit ${result.exitCode}`}, ${seconds}s`,
        };
      },
    };
  },
});
