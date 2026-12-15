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

function describeOs(): string {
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

/**
 * Project instructions (ANVIL.md and friends) are appended after the base
 * prompt, clearly labelled, so the model can tell Anvil's rules from the
 * project's.
 */
export function coderSystemPrompt(env: PromptEnvironment, projectInstructions?: string): string {
  const base = renderPrompt('agent', {
    os: env.os ?? describeOs(),
    shell: env.shell ?? describeShell(),
    cwd: env.cwd,
    date: env.date ?? new Date().toISOString().slice(0, 10),
  });
  const extra = projectInstructions?.trim();
  return extra
    ? `${base}\n# Project instructions\nThe project's maintainers wrote these for you:\n\n${extra}\n`
    : base;
}

/**
 * Tools offered to a model. Small models get the core set only: every extra
 * tool description costs context and makes a wrong pick more likely.
 */
export function selectTools(tier: ModelTier, all: readonly AnyTool[] = builtinTools()): AnyTool[] {
  return tier === 'small' ? all.filter((tool) => tool.tier === 'core') : [...all];
}
