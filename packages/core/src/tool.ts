import { z } from 'zod';
import type { Config } from './config/schema.js';
import type { ToolSpec } from './model.js';
import type { Sandbox } from './sandbox.js';

/**
 * The tool contract. A tool is one file that exports one Tool.
 *
 * Tools run in two phases so the user can approve exactly what will happen:
 * `prepare` validates the request and works out the effect (for an edit, the
 * diff) without side effects; the agent loop then checks permissions, shows
 * the preview if approval is needed, and only then calls `run`. A request
 * that cannot succeed (file not found, search text not found) returns a
 * ToolResult from `prepare` directly and never reaches the user.
 */

export type ToolKind = 'read' | 'write' | 'exec' | 'network' | 'meta';

/**
 * core: offered to every agent and model tier.
 * extended: offered to medium/large tiers or agents that ask for them.
 */
export type ToolTier = 'core' | 'extended';

export interface FileDiff {
  /** Project-relative path. */
  path: string;
  /** Unified diff text (without the ---/+++ header). */
  diff: string;
  added: number;
  removed: number;
  isNew: boolean;
}

/** What the user is shown when asked to approve an action. */
export interface ActionPreview {
  /** One line, e.g. "Edit src/server.ts" or "Run: npm test". */
  title: string;
  diffs?: FileDiff[];
  /** For commands: the exact command line. */
  command?: string;
  /** Why approval is needed, e.g. "writes files" or "uses the network". */
  reason?: string;
}

export interface ToolResult {
  /** What the model sees. */
  content: string;
  isError?: boolean;
  /** One-line summary for the collapsed UI view, e.g. "120 lines". */
  summary?: string;
  /** Files this result changed, for diffs in the transcript and checkpoints. */
  diffs?: FileDiff[];
  /** Text the UI always shows under the result, e.g. a task list. */
  display?: string;
  /** The tests already passed after these changes (a sub-agent ran them). */
  tested?: boolean;
}

export interface ToolAction {
  preview: ActionPreview;
  /**
   * Permission key for "always allow" answers. Defaults to the tool name;
   * run_command uses the command's program and subcommand.
   */
  permissionKey?: string;
  /** Whether this action changes files in the project (triggers a checkpoint). */
  writes: boolean;
  run(): Promise<ToolResult>;
}

export type Prepared = ToolAction | ToolResult;

export function isToolAction(value: Prepared): value is ToolAction {
  return typeof (value as ToolAction).run === 'function';
}

/** Per-session facts tools share, e.g. which files the model has read. */
export interface SessionState {
  /** Project-relative paths the model has read (full or partial) this session. */
  readonly filesRead: Set<string>;
  /** The model's checklist for the current task (update_todos). */
  todos?: TodoItem[];
}

export interface TodoItem {
  text: string;
  status: 'todo' | 'doing' | 'done';
}

export interface ToolContext {
  root: string;
  sandbox: Sandbox;
  config: Config;
  session: SessionState;
  signal: AbortSignal;
  /** Streamed output from long-running tools (commands). */
  onOutput?: (chunk: string) => void;
  /** Ask the user a question and wait for the answer (ask_user). */
  askUser?: (question: string) => Promise<string>;
  /** Approximate character budget for a single tool result. */
  resultBudgetChars: number;
  /**
   * Find a syntax error in a file's new content, if the language is known.
   * Edit tools use it to warn the model about an edit that broke the file.
   */
  checkSyntax?: SyntaxChecker;
}

export interface SyntaxProblem {
  /** 1-based line of the first error. */
  line: number;
  /** The text of that line, trimmed. */
  text: string;
}

export type SyntaxChecker = (path: string, content: string) => Promise<SyntaxProblem | undefined>;

export interface Tool<I = unknown> {
  name: string;
  /** For a 7B reader: what it does, when to use it, one important caveat. */
  description: string;
  input: z.ZodType<I>;
  kind: ToolKind;
  tier: ToolTier;
  example?: Record<string, string>;
  argAliases?: Record<string, string>;
  nameAliases?: string[];
  /** Parameters holding code or file content, whose whitespace matters. */
  rawParams?: string[];
  /**
   * The JSON Schema shown to the model, when it does not come from `input`:
   * tools from MCP servers bring their own and validate on the server.
   */
  parameters?: Record<string, unknown>;
  prepare(input: I, ctx: ToolContext): Promise<Prepared>;
}

/** Erase the input type so heterogeneous tools can share a list. */
export type AnyTool = Tool<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function defineTool<I>(tool: Tool<I>): Tool<I> {
  return tool;
}

/** The provider-facing description of a tool. */
export function toolSpec(tool: AnyTool): ToolSpec {
  const schema =
    tool.parameters !== undefined
      ? { ...tool.parameters }
      : (z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }) as Record<
          string,
          unknown
        >);
  delete schema.$schema;
  return {
    name: tool.name,
    description: tool.description,
    parameters: schema,
    ...(tool.example ? { example: tool.example } : {}),
    ...(tool.rawParams ? { rawParams: tool.rawParams } : {}),
    ...(tool.argAliases ? { argAliases: tool.argAliases } : {}),
    ...(tool.nameAliases ? { nameAliases: tool.nameAliases } : {}),
  };
}

/** A result for a request that failed before reaching the user. */
export function toolError(content: string): ToolResult {
  return { content, isError: true };
}
