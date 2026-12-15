import { platform, release } from 'node:os';
import { BRAND, type AnyTool, type ModelTier } from '@anvil/core';
import { builtinTools } from '@anvil/tools';
import { renderPrompt } from './prompts.js';

export interface PromptEnvironment {
  cwd: string;
  os?: string;
  shell?: string;
  date?: string;
}

export function describeOs(): string {
  const names: Record<string, string> = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' };
  return `${names[platform()] ?? platform()} ${release()}`;
}

/** The prompt for /init: explore the project and write its instructions file. */
export function initPrompt(existing?: string): string {
  return renderPrompt('init', {
    file: BRAND.instructionsFile,
    existing: existing
      ? `\n\n${BRAND.instructionsFile} already exists. Read it first, keep what is still correct, and improve the rest.`
      : '',
  });
}

/** The shell run_command uses on this platform. */
export function describeShell(): string {
  return platform() === 'win32' ? 'cmd.exe' : 'bash';
}

export interface PromptContext {
  /** Project instructions (ANVIL.md and friends). */
  instructions?: string;
  /** The list of skills (see skills.ts). */
  skills?: string;
  /** Ranked map of the project's code (see @anvil/index). */
  repoMap?: string;
}

/**
 * The coding agent's system prompt. Project instructions and the repo map are
 * appended after the base prompt, clearly labelled, so the model can tell
 * Anvil's rules from the project's. Both are fixed for a session (rebuilt only
 * on /clear, /init or /map) so local servers can reuse their prompt cache.
 */
export function coderSystemPrompt(env: PromptEnvironment, context: PromptContext = {}): string {
  const text = renderPrompt('agent', {
    os: env.os ?? describeOs(),
    shell: env.shell ?? describeShell(),
    cwd: env.cwd,
    date: env.date ?? new Date().toISOString().slice(0, 10),
  });
  return withProjectContext(text, context);
}

/** Append project instructions and the repo map to a base prompt, clearly labelled. */
export function withProjectContext(base: string, context: PromptContext): string {
  let text = base;
  const instructions = context.instructions?.trim();
  if (instructions) {
    text += `\n# Project instructions\nThe project's maintainers wrote these for you:\n\n${instructions}\n`;
  }
  const skills = context.skills?.trim();
  if (skills) text += `\n# Skills\n${skills}\n`;
  const map = context.repoMap?.trim();
  if (map) {
    text += `\n# Repository map\nThe project's most used files and definitions, with line numbers. It shows only signatures: read a file before you edit it.\n\n${map}\n`;
  }
  return text;
}

/**
 * Token budget for the repo map: enough to orient a model without crowding
 * out the task. Small models get less, and never more than 10% of the context.
 */
export function repoMapBudget(tier: ModelTier, contextWindow: number, configured?: number): number {
  const byTier: Record<ModelTier, number> = { small: 1024, medium: 2048, large: 4096 };
  const cap = Math.floor(contextWindow * 0.1);
  return Math.min(configured ?? byTier[tier], cap);
}

/**
 * Tools offered to a model. Small models get the core set only: every extra
 * tool description costs context and makes a wrong pick more likely.
 */
export function selectTools(tier: ModelTier, all: readonly AnyTool[] = builtinTools()): AnyTool[] {
  return tier === 'small' ? all.filter((tool) => tool.tier === 'core') : [...all];
}
