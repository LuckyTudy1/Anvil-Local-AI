/**
 * Shell command classification (DESIGN.md §9).
 *
 * The command line is tokenised with POSIX quoting rules and split into simple
 * commands at `&& || ; | &` and newlines. Each simple command is classified on
 * its own and the strictest verdict wins, so "npm test && rm -rf build" asks
 * even though "npm test" alone is allowed.
 *
 * The classifier is deliberately conservative: anything it does not
 * understand (unknown programs, command substitution, redirection into files)
 * needs approval. A small set of patterns is refused outright.
 */

export type ShellVerdict = 'allow' | 'ask' | 'deny';

export interface ShellClassification {
  verdict: ShellVerdict;
  /** Human-readable reason, shown in approval prompts and to the model on denial. */
  reason: string;
}

interface Token {
  value: string;
  /** True for unquoted operators such as && | ; > */
  op: boolean;
}

export interface ParsedCommand {
  argv: string[];
  /** Redirect targets (files written by > or >>). */
  writes: string[];
}

export interface ParsedLine {
  commands: ParsedCommand[];
  substitution: boolean;
  background: boolean;
  /** Tokenisation failed (unterminated quote and the like). */
  malformed: boolean;
}

const OPERATORS = ['&&', '||', '>>', '&>', '2>', ';', '|', '&', '>', '<'];

export function tokenize(line: string): {
  tokens: Token[];
  substitution: boolean;
  malformed: boolean;
} {
  const tokens: Token[] = [];
  let current = '';
  let hasCurrent = false;
  let substitution = false;
  const push = () => {
    if (hasCurrent) tokens.push({ value: current, op: false });
    current = '';
    hasCurrent = false;
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '\\') {
      if (i + 1 < line.length) {
        if (line[i + 1] !== '\n') current += line[i + 1];
        hasCurrent = true;
        i++;
      }
      continue;
    }
    if (c === "'") {
      const end = line.indexOf("'", i + 1);
      if (end === -1) return { tokens, substitution, malformed: true };
      current += line.slice(i + 1, end);
      hasCurrent = true;
      i = end;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      for (; j < line.length && line[j] !== '"'; j++) {
        if (line[j] === '\\' && j + 1 < line.length) {
          current += line[j + 1];
          j++;
          continue;
        }
        if (line[j] === '`' || (line[j] === '$' && line[j + 1] === '(')) substitution = true;
        current += line[j];
      }
      if (j >= line.length) return { tokens, substitution, malformed: true };
      hasCurrent = true;
      i = j;
      continue;
    }
    if (c === '`' || (c === '$' && line[i + 1] === '(')) substitution = true;
    if (c === '<' && line[i + 1] === '(') substitution = true; // process substitution
    if (c === ' ' || c === '\t') {
      push();
      continue;
    }
    if (c === '\n') {
      push();
      tokens.push({ value: ';', op: true });
      continue;
    }
    if (c === '#' && !hasCurrent) break; // comment to end of line
    const op = OPERATORS.find((o) => line.startsWith(o, i));
    if (op !== undefined) {
      // "2>&1" and ">&2" duplicate descriptors; they write nothing.
      if ((op === '>' || op === '2>') && line[i + op.length] === '&') {
        push();
        i += op.length;
        while (i + 1 < line.length && /[\d-]/.test(line[i + 1]!)) i++;
        continue;
      }
      if (op === '2>' && hasCurrent) {
        // "a2>b" is not a redirect of fd 2; treat the 2 as part of the word.
        current += c;
        continue;
      }
      push();
      tokens.push({ value: op, op: true });
      i += op.length - 1;
      continue;
    }
    current += c;
    hasCurrent = true;
  }
  push();
  return { tokens, substitution, malformed: false };
}

export function parseCommandLine(line: string): ParsedLine {
  const { tokens, substitution, malformed } = tokenize(line);
  const commands: ParsedCommand[] = [];
  let background = false;
  let current: ParsedCommand = { argv: [], writes: [] };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (!token.op) {
      current.argv.push(token.value);
      continue;
    }
    if (
      token.value === '>' ||
      token.value === '>>' ||
      token.value === '&>' ||
      token.value === '2>'
    ) {
      const target = tokens[i + 1];
      if (target && !target.op) {
        current.writes.push(target.value);
        i++;
      }
      continue;
    }
    if (token.value === '<') {
      i++; // input redirection reads a file; skip its target
      continue;
    }
    if (token.value === '&') background = true;
    if (current.argv.length > 0 || current.writes.length > 0) commands.push(current);
    current = { argv: [], writes: [] };
  }
  if (current.argv.length > 0 || current.writes.length > 0) commands.push(current);
  return { commands, substitution, background, malformed };
}

// ---------------------------------------------------------------------------
// Rules

/** Refused outright. Matched against the raw line, so quoting cannot hide them. */
const HARD_DENY: Array<[RegExp, string]> = [
  [
    /\brm\b(?=[^;&|\n]*\s(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)(?=\s|$))[^;&|\n]*\s(\/|\/\*|~|~\/|~\/\*|\$HOME\/?\*?|\.|\.\/|\.\/\*|\*|\.\.|\.\.\/)(?=\s|$|;|&|\|)/,
    'recursive delete of the filesystem root, your home folder or the whole project',
  ],
  [/\bmkfs(\.\w+)?\b/, 'formats a filesystem'],
  [/\bdd\b[^\n]*\bof=\/dev\//, 'writes directly to a device'],
  [/:\s*\(\s*\)\s*\{[^}]*:\s*\|\s*:/, 'fork bomb'],
  [
    /\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(ba|z|da|k|fi)?sh\b/,
    'pipes a download straight into a shell',
  ],
  [
    /\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(python\d?|node|perl|ruby)\b/,
    'pipes a download straight into an interpreter',
  ],
  [/\bchmod\s+(-[a-zA-Z]*\s+)*-?R?\s*777\s+\/(\s|$)/, 'makes the whole filesystem world-writable'],
  [/\b(shutdown|reboot|halt|poweroff)\b/, 'shuts down or restarts the machine'],
  [/>\s*\/dev\/(sd|nvme|hd|disk)/, 'writes directly to a disk device'],
  [/\bgit\s+push\b[^\n]*(--force\b|-f\b)[^\n]*\b(main|master)\b/, 'force-pushes to a main branch'],
];

/** Programs that only read (with the exceptions handled in `readOnly`). */
const READ_ONLY = new Set([
  'ls',
  'cat',
  'head',
  'tail',
  'wc',
  'pwd',
  'echo',
  'printf',
  'which',
  'whereis',
  'type',
  'file',
  'stat',
  'du',
  'df',
  'tree',
  'grep',
  'egrep',
  'fgrep',
  'rg',
  'ag',
  'sort',
  'uniq',
  'cut',
  'tr',
  'diff',
  'cmp',
  'basename',
  'dirname',
  'realpath',
  'readlink',
  'date',
  'uname',
  'whoami',
  'id',
  'true',
  'false',
  'test',
  '[',
  'jq',
  'nl',
  'less',
  'more',
  'column',
  'comm',
  'md5sum',
  'sha1sum',
  'sha256sum',
  'shasum',
  'hostname',
  'locale',
  'printenv',
  'seq',
  'expr',
  'sleep',
]);

const GIT_READ_ONLY = new Set([
  'status',
  'diff',
  'log',
  'show',
  'rev-parse',
  'ls-files',
  'blame',
  'grep',
  'describe',
  'shortlog',
  'cat-file',
  'ls-tree',
  'whatchanged',
  'reflog',
  'merge-base',
  'name-rev',
]);

const NETWORK = new Set([
  'curl',
  'wget',
  'ssh',
  'scp',
  'sftp',
  'rsync',
  'nc',
  'ncat',
  'telnet',
  'ftp',
  'ping',
  'dig',
  'nslookup',
  'http',
  'https',
  'aria2c',
]);

const PACKAGE_MANAGERS = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'pip',
  'pip3',
  'uv',
  'poetry',
  'cargo',
  'go',
  'gem',
  'bundle',
  'composer',
  'dotnet',
  'apt',
  'apt-get',
  'brew',
  'dnf',
  'yum',
  'pacman',
]);

/** "<program> <args...>" forms that run a project's tests or checks without writing. */
const CHECK_COMMANDS: RegExp[] = [
  /^(npm|pnpm|yarn|bun) (run )?test\b/,
  /^(npm|pnpm|yarn|bun) (run )?(lint|typecheck|type-check|check|tsc)\b(?!.*--fix)/,
  /^(npx|pnpm exec|pnpm dlx|yarn|bunx) (vitest|jest|mocha|tsc|eslint|prettier --check|ava|playwright test)\b(?!.*(--fix|--write| -w\b))/,
  /^(vitest|jest|mocha|ava)\b(?!.*--watch)/,
  /^tsc\b(?!.*--watch)/,
  /^eslint\b(?!.*--fix)/,
  /^prettier (--check|-c)\b/,
  /^(python3?|py) -m (pytest|unittest|mypy|pyflakes|compileall)\b/,
  /^(pytest|mypy|pyright|ruff check)\b(?!.*--fix)/,
  /^cargo (test|check|clippy|build)\b/,
  /^go (test|vet|build)\b/,
  /^dotnet (test|build)\b/,
  /^(godot|godot4) (--headless )?.*--check-only\b/,
  /^(phpunit|rspec|mix test|deno test|deno check|deno lint)\b/,
  /^(gradle|\.\/gradlew|mvn) (test|check)\b/,
  /^(node|python3?|ruby|php|java|go|rustc|deno|bun|cargo|dotnet|godot|godot4|tsc) (--version|-v|-V|version)$/,
];

function readOnly(argv: string[]): boolean {
  const [program, ...args] = argv;
  if (program === undefined) return true;
  if (program === 'find') {
    return !args.some((a) => /^-(delete|exec|execdir|ok|okdir|fprint|fprintf|fls)$/.test(a));
  }
  if (program === 'sed') return !args.some((a) => /^(-i|--in-place)/.test(a));
  if (program === 'awk' || program === 'gawk') {
    return !args.some((a) => /system\s*\(|>\s*"|\|\s*"|getline/.test(a));
  }
  if (program === 'git') {
    const sub = args.find((a) => !a.startsWith('-'));
    if (sub === undefined) return true;
    if (GIT_READ_ONLY.has(sub)) return !args.includes('--output');
    if (sub === 'branch' || sub === 'tag' || sub === 'remote' || sub === 'stash') {
      const rest = args.slice(args.indexOf(sub) + 1);
      if (sub === 'stash') return rest[0] === 'list' || rest[0] === 'show';
      return rest.every((a) =>
        /^(-a|-r|-v|-vv|--all|--list|-l|--remotes|--verbose|--show-current)$/.test(a),
      );
    }
    return false;
  }
  return READ_ONLY.has(program);
}

function describe(argv: string[]): string {
  return argv.slice(0, 3).join(' ');
}

function stripEnvAssignments(argv: string[]): string[] {
  let i = 0;
  while (i < argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[i]!)) i++;
  return argv.slice(i);
}

function classifyCommand(cmd: ParsedCommand): ShellClassification {
  const argv = stripEnvAssignments(cmd.argv);
  const writes = cmd.writes.filter((w) => w !== '/dev/null');
  if (writes.length > 0) return { verdict: 'ask', reason: `writes to ${writes.join(', ')}` };
  if (argv.length === 0) return { verdict: 'allow', reason: 'no command' };
  const program = argv[0]!.replace(/^.*\//, '');
  if (program === 'sudo' || program === 'doas' || program === 'su') {
    return { verdict: 'ask', reason: 'runs with elevated privileges' };
  }
  if (NETWORK.has(program)) return { verdict: 'ask', reason: 'uses the network' };
  if (program === 'git' && argv.some((a) => /^(push|pull|fetch|clone|submodule)$/.test(a))) {
    return { verdict: 'ask', reason: 'uses the network' };
  }
  const joined = [program, ...argv.slice(1)].join(' ');
  if (CHECK_COMMANDS.some((re) => re.test(joined))) {
    return { verdict: 'allow', reason: 'runs tests or checks' };
  }
  if (readOnly([program, ...argv.slice(1)])) return { verdict: 'allow', reason: 'read-only' };
  if (
    PACKAGE_MANAGERS.has(program) &&
    argv.some((a) => /^(install|i|add|update|upgrade|remove|uninstall|ci|get)$/.test(a))
  ) {
    return { verdict: 'ask', reason: 'installs or removes packages (uses the network)' };
  }
  if (program === 'rm' || program === 'rmdir' || program === 'unlink' || program === 'shred') {
    return { verdict: 'ask', reason: 'deletes files' };
  }
  return { verdict: 'ask', reason: `runs ${describe(argv)}` };
}

const STRICTNESS: Record<ShellVerdict, number> = { allow: 0, ask: 1, deny: 2 };

export interface ShellRules {
  /** Command prefixes the user always allows. */
  allow: readonly string[];
  /** Command prefixes the user always refuses. */
  deny: readonly string[];
}

function matchesPrefix(command: string, prefix: string): boolean {
  const c = command.trim();
  const p = prefix.trim();
  return c === p || c.startsWith(`${p} `);
}

export function classifyShellCommand(
  line: string,
  rules: ShellRules = { allow: [], deny: [] },
): ShellClassification {
  for (const [pattern, reason] of HARD_DENY) {
    if (pattern.test(line)) return { verdict: 'deny', reason: `refused: ${reason}` };
  }
  const parsed = parseCommandLine(line);
  if (parsed.malformed) return { verdict: 'ask', reason: 'could not parse the command' };

  let result: ShellClassification = { verdict: 'allow', reason: 'read-only' };
  const raise = (next: ShellClassification) => {
    if (STRICTNESS[next.verdict] > STRICTNESS[result.verdict]) result = next;
  };
  if (parsed.substitution) raise({ verdict: 'ask', reason: 'uses command substitution' });
  if (parsed.background) raise({ verdict: 'ask', reason: 'runs a command in the background' });

  for (const cmd of parsed.commands) {
    const text = stripEnvAssignments(cmd.argv).join(' ');
    const denied = rules.deny.find((p) => matchesPrefix(text, p));
    if (denied !== undefined) {
      raise({ verdict: 'deny', reason: `refused by your rule "${denied}"` });
      continue;
    }
    const allowed = rules.allow.find((p) => matchesPrefix(text, p));
    if (allowed !== undefined && cmd.writes.every((w) => w === '/dev/null')) continue;
    raise(classifyCommand(cmd));
  }
  return result;
}

/**
 * The key used for "always allow this" answers: program plus subcommand
 * ("npm run build", "git commit", "python"), so approving one npm script does
 * not approve every npm command.
 */
export function commandPermissionKey(line: string): string {
  const first = parseCommandLine(line).commands[0];
  if (!first) return line.trim();
  const argv = stripEnvAssignments(first.argv);
  const [program, ...rest] = argv;
  if (program === undefined) return line.trim();
  const words = [program];
  for (const arg of rest) {
    if (arg.startsWith('-') || words.length >= 3) break;
    words.push(arg);
    if (!['run', 'exec', 'x', 'dlx'].includes(arg)) break;
  }
  return words.join(' ');
}
