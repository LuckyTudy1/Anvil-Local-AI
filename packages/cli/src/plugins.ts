import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  defineTool,
  errorMessage,
  toolError,
  type AnyTool,
  type Config,
  type ToolKind,
  type ToolTier,
} from '@anvil/core';
import { z } from 'zod';

/**
 * Plugins (M5, D-025): JavaScript modules listed under `plugins` in the
 * user's config, or in a trusted project's. A plugin exports a function, or
 * an object with a setup function, that receives the API below. The API
 * hands over zod and the tool helpers, so a plugin is a single file with
 * no dependencies.
 *
 *   export default {
 *     name: 'word-count',
 *     setup(api) {
 *       api.registerTool(api.defineTool({ name: 'word_count', ... }));
 *     },
 *   };
 */

export interface PluginApi {
  /** Add a tool the model can call. */
  registerTool(tool: AnyTool): void;
  /** Show a line to the user at startup. */
  log(message: string): void;
  /** The project root and the merged config (read-only). */
  readonly root: string;
  readonly config: Readonly<Config>;
  readonly defineTool: typeof defineTool;
  readonly toolError: typeof toolError;
  readonly z: typeof z;
  /** The API version; bumped on breaking changes. */
  readonly version: 1;
}

type PluginSetup = (api: PluginApi) => void | Promise<void>;
type PluginModule = { default?: unknown; setup?: unknown; name?: unknown };

export interface LoadedPlugins {
  tools: AnyTool[];
  /** "name (path)" for each plugin that loaded. */
  loaded: string[];
  /** Lines for the user: plugin logs and problems. */
  messages: string[];
}

const KINDS: readonly ToolKind[] = ['read', 'write', 'exec', 'network', 'meta'];
const TIERS: readonly ToolTier[] = ['core', 'extended'];
const TOOL_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** Where a plugin spec points: a path (absolute, ~/, or relative to ~/.anvil) or a package name. */
export function resolvePluginPath(spec: string, home: string, root: string): string {
  if (spec.startsWith('~/')) return join(homedir(), spec.slice(2));
  if (isAbsolute(spec)) return spec;
  if (spec.startsWith('.')) return resolve(home, spec);
  // A package name: the project's node_modules first, then Anvil's home.
  for (const base of [root, home]) {
    try {
      return createRequire(join(base, 'package.json')).resolve(spec);
    } catch {
      // Try the next place.
    }
  }
  throw new Error(`cannot find the package ${spec} (install it in the project or in ${home})`);
}

/** Why a registered tool would break the agent, or undefined if it is fine. */
export function toolProblem(tool: unknown): string | undefined {
  if (tool === null || typeof tool !== 'object') return 'a tool must be an object';
  const t = tool as Partial<AnyTool>;
  if (typeof t.name !== 'string' || !TOOL_NAME.test(t.name)) {
    return 'name must start with a letter and use only letters, digits, _ and - (at most 64)';
  }
  if (typeof t.description !== 'string' || t.description.trim() === '') {
    return `${t.name}: description is required`;
  }
  if (!t.input || typeof (t.input as { safeParse?: unknown }).safeParse !== 'function') {
    return `${t.name}: input must be a zod schema (use api.z.object({...}))`;
  }
  if (!KINDS.includes(t.kind as ToolKind))
    return `${t.name}: kind must be one of ${KINDS.join(', ')}`;
  if (!TIERS.includes(t.tier as ToolTier)) return `${t.name}: tier must be core or extended`;
  if (typeof t.prepare !== 'function') return `${t.name}: prepare must be a function`;
  return undefined;
}

function setupOf(module: PluginModule): { name?: string; setup?: PluginSetup } {
  const exported = module.default ?? module;
  if (typeof exported === 'function') return { setup: exported as PluginSetup };
  if (exported && typeof exported === 'object') {
    const object = exported as { name?: unknown; setup?: unknown };
    return {
      ...(typeof object.name === 'string' ? { name: object.name } : {}),
      ...(typeof object.setup === 'function' ? { setup: object.setup as PluginSetup } : {}),
    };
  }
  return {};
}

/** Load every plugin; a broken plugin is reported and skipped, never fatal. */
export async function loadPlugins(
  specs: readonly string[],
  options: { home: string; root: string; config: Config; reserved: ReadonlySet<string> },
): Promise<LoadedPlugins> {
  const result: LoadedPlugins = { tools: [], loaded: [], messages: [] };
  const taken = new Set(options.reserved);
  for (const spec of specs) {
    let path: string;
    let module: PluginModule;
    try {
      path = resolvePluginPath(spec, options.home, options.root);
      module = (await import(pathToFileURL(path).href)) as PluginModule;
    } catch (error) {
      result.messages.push(`Plugin ${spec} did not load: ${errorMessage(error)}`);
      continue;
    }
    const { name = spec, setup } = setupOf(module);
    if (!setup) {
      result.messages.push(
        `Plugin ${spec} did not load: export a setup function, or { name, setup }, as default.`,
      );
      continue;
    }
    const tools: AnyTool[] = [];
    const api: PluginApi = {
      registerTool(tool) {
        const problem = toolProblem(tool);
        if (problem) throw new Error(problem);
        if (taken.has(tool.name)) throw new Error(`a tool named ${tool.name} already exists`);
        taken.add(tool.name);
        tools.push(tool);
      },
      log: (message) => result.messages.push(`${name}: ${message}`),
      root: options.root,
      config: options.config,
      defineTool,
      toolError,
      z,
      version: 1,
    };
    try {
      await setup(api);
    } catch (error) {
      for (const tool of tools) taken.delete(tool.name);
      result.messages.push(`Plugin ${name} failed to set up: ${errorMessage(error)}`);
      continue;
    }
    result.tools.push(...tools);
    result.loaded.push(`${name} (${path})`);
  }
  return result;
}
