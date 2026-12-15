import { readFile } from 'node:fs/promises';
import { parse as parseToml, TomlError } from 'smol-toml';
import type { z } from 'zod';
import { BRAND } from '../brand.js';
import { AnvilError } from '../errors.js';
import { anvilHome, globalConfigPath, projectConfigPath } from './paths.js';
import { ConfigSchema, DEFAULT_PROVIDERS, type Config, type PermissionLevel } from './schema.js';
import { isProjectTrusted } from './trust.js';

export interface LoadConfigOptions {
  projectRoot: string;
  /** Global state dir. Defaults to $ANVIL_HOME or ~/.anvil. */
  home?: string;
  env?: NodeJS.ProcessEnv;
  /** Highest-precedence overrides, typically from CLI flags. */
  overrides?: { provider?: string; model?: string };
}

export interface LoadedConfig {
  config: Config;
  /** Config files that existed and were applied, lowest precedence first. */
  sources: string[];
  /** Human-readable notes, e.g. settings ignored because the project is untrusted. */
  warnings: string[];
  projectTrusted: boolean;
  home: string;
}

type RawObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is RawObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Objects merge key by key; arrays and scalars from `over` replace `base`. */
export function deepMerge(base: RawObject, over: RawObject): RawObject {
  const out: RawObject = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const existing = out[key];
    out[key] = isPlainObject(existing) && isPlainObject(value) ? deepMerge(existing, value) : value;
  }
  return out;
}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(top level)';
      return `  - ${path}: ${issue.message}`;
    })
    .join('\n');
}

async function readTomlFile(file: string): Promise<RawObject | undefined> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new AnvilError(`Could not read config file ${file}.`, { cause: error });
  }
  let raw: unknown;
  try {
    raw = parseToml(text);
  } catch (error) {
    const where = error instanceof TomlError ? ` (line ${error.line}, column ${error.column})` : '';
    throw new AnvilError(`Config file ${file} is not valid TOML${where}.`, {
      hint: error instanceof Error ? error.message.split('\n')[0] : undefined,
      cause: error,
    });
  }
  const checked = ConfigSchema.safeParse(raw);
  if (!checked.success) {
    throw new AnvilError(`Invalid settings in ${file}:\n${formatIssues(checked.error)}`, {
      hint: 'See docs/configuration.md for every option and its allowed values.',
    });
  }
  return raw as RawObject;
}

const STRICTNESS: Record<PermissionLevel, number> = { allow: 0, ask: 1, deny: 2 };

/**
 * Remove settings an untrusted project config is not allowed to make (DESIGN.md
 * §9): anything that loosens permissions, enables network tools, defines or
 * redirects model providers, runs code (MCP servers, plugins) or changes the
 * command sandbox. Returns the kept settings and a list of what was
 * dropped, for warnings.
 */
export function restrictUntrusted(raw: RawObject): { kept: RawObject; ignored: string[] } {
  const ignored: string[] = [];
  const kept = structuredClone(raw);

  if ('providers' in kept) {
    delete kept.providers;
    ignored.push('providers (a project cannot define or redirect model providers)');
  }
  // Both run code on this machine.
  if ('mcp' in kept) {
    delete kept.mcp;
    ignored.push('mcp (a project cannot start MCP servers)');
  }
  if ('plugins' in kept) {
    delete kept.plugins;
    ignored.push('plugins (a project cannot load plugins)');
  }
  // It could turn the sandbox off, open its network or pick the image.
  if ('sandbox' in kept) {
    delete kept.sandbox;
    ignored.push('sandbox (a project cannot change the command sandbox)');
  }

  const permissions = kept.permissions;
  if (isPlainObject(permissions)) {
    const tools = permissions.tools;
    if (isPlainObject(tools)) {
      for (const [tool, level] of Object.entries(tools)) {
        if (STRICTNESS[level as PermissionLevel] < STRICTNESS.ask) {
          delete tools[tool];
          ignored.push(`permissions.tools.${tool} = "${String(level)}"`);
        }
      }
    }
    const shell = permissions.shell;
    if (isPlainObject(shell) && Array.isArray(shell.allow) && shell.allow.length > 0) {
      delete shell.allow;
      ignored.push('permissions.shell.allow');
    }
  }

  const tools = kept.tools;
  if (isPlainObject(tools) && tools.web_fetch === true) {
    delete tools.web_fetch;
    ignored.push('tools.web_fetch = true');
  }

  return { kept, ignored };
}

function envOverrides(env: NodeJS.ProcessEnv): RawObject {
  const model: RawObject = {};
  const provider = env[`${BRAND.envPrefix}PROVIDER`];
  const name = env[`${BRAND.envPrefix}MODEL`];
  if (provider) model.provider = provider;
  if (name) model.name = name;
  return Object.keys(model).length > 0 ? { model } : {};
}

/**
 * Load and validate configuration. Precedence, lowest first: built-in defaults,
 * global file, project file (restricted unless trusted), environment
 * (ANVIL_PROVIDER, ANVIL_MODEL), explicit overrides.
 */
export async function loadConfig(options: LoadConfigOptions): Promise<LoadedConfig> {
  const env = options.env ?? process.env;
  const home = options.home ?? anvilHome(env);
  const sources: string[] = [];
  const warnings: string[] = [];

  let merged: RawObject = { providers: structuredClone(DEFAULT_PROVIDERS) };

  const globalFile = globalConfigPath(home);
  const globalRaw = await readTomlFile(globalFile);
  if (globalRaw) {
    merged = deepMerge(merged, globalRaw);
    sources.push(globalFile);
  }

  const projectTrusted = await isProjectTrusted(home, options.projectRoot);
  const projectFile = projectConfigPath(options.projectRoot);
  const projectRaw = await readTomlFile(projectFile);
  if (projectRaw) {
    let applied = projectRaw;
    if (!projectTrusted) {
      const { kept, ignored } = restrictUntrusted(projectRaw);
      applied = kept;
      if (ignored.length > 0) {
        warnings.push(
          `Ignored settings in ${projectFile} because this project is not trusted: ` +
            `${ignored.join(', ')}. Run \`${BRAND.bin} trust\` to allow them.`,
        );
      }
    }
    merged = deepMerge(merged, applied);
    sources.push(projectFile);
  }

  merged = deepMerge(merged, envOverrides(env));
  const cli: RawObject = {};
  if (options.overrides?.provider) cli.provider = options.overrides.provider;
  if (options.overrides?.model) cli.name = options.overrides.model;
  if (Object.keys(cli).length > 0) merged = deepMerge(merged, { model: cli });

  const result = ConfigSchema.safeParse(merged);
  if (!result.success) {
    throw new AnvilError(`Invalid configuration:\n${formatIssues(result.error)}`);
  }
  const config = result.data;
  if (config.model.provider !== undefined && !(config.model.provider in config.providers)) {
    throw new AnvilError(`Unknown provider "${config.model.provider}".`, {
      hint: `Configured providers: ${Object.keys(config.providers).join(', ')}.`,
    });
  }
  return { config, sources, warnings, projectTrusted, home };
}
