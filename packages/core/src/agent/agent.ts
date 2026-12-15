import type { CheckpointStore, Checkpoint } from '../checkpoints.js';
import type { Config } from '../config/schema.js';
import { errorMessage, errorWithHint, isAbortError } from '../errors.js';
import type {
  Message,
  ModelProfile,
  ModelProvider,
  ProviderReplay,
  ToolCall,
  ToolSpec,
  Usage,
} from '../model.js';
import type { AgentMode, Approver, PermissionPolicy } from '../permissions/policy.js';
import type { Sandbox } from '../sandbox.js';
import {
  defineTool,
  isToolAction,
  toolSpec,
  type AnyTool,
  type FileDiff,
  type SessionState,
  type TodoItem,
  type ToolContext,
  type SyntaxChecker,
  type ToolResult,
} from '../tool.js';
import { truncateMiddle } from '../util/text.js';
import { z } from 'zod';
import { compactHistory, planCompaction, type CompactionResult } from './compact.js';
import { contextBudget, fitToContext } from './context.js';
import { LoopGuard, type GuardVerdict } from './loop-guard.js';
import { TokenCounter } from './tokens.js';

/**
 * The agent loop (DESIGN.md §8): call the model, run the tools it asks for,
 * feed results back, repeat until it answers without tools, a budget runs
 * out, the user interrupts, or the loop guard decides it is stuck.
 *
 * Everything observable is emitted as an AgentEvent, so the TUI, headless
 * mode and tests all drive the same code.
 */

export type TurnEndReason = 'done' | 'max_steps' | 'aborted' | 'denied' | 'stuck' | 'error';

export type ToolStatus = 'ok' | 'error' | 'denied' | 'skipped';

export type AgentEvent =
  | { type: 'step_start'; step: number }
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; call: ToolCall }
  | { type: 'tool_output'; callId: string; chunk: string }
  | { type: 'tool_result'; call: ToolCall; result: ToolResult; status: ToolStatus }
  | { type: 'checkpoint'; checkpoint: Checkpoint }
  | { type: 'notice'; level: 'info' | 'warn'; message: string }
  /** Token counts reported by the server for one model call. */
  | { type: 'usage'; usage: Usage }
  /** Prompt size after each model call; estimated when the server reports no usage. */
  | { type: 'context'; tokens: number; window: number; estimated: boolean }
  /** Older history was replaced by a summary. */
  | { type: 'compacted'; beforeTokens: number; afterTokens: number }
  | { type: 'turn_end'; reason: TurnEndReason; message?: string };

export interface AgentOptions {
  provider: ModelProvider;
  model: string;
  profile: ModelProfile;
  tools: AnyTool[];
  systemPrompt: string;
  sandbox: Sandbox;
  config: Config;
  policy: PermissionPolicy;
  approver: Approver;
  askUser?: (question: string) => Promise<string>;
  checkpoints?: CheckpointStore;
  /** System prompt for summarising old history; compaction is off without it. */
  compactPrompt?: string;
  /** Lets edit tools warn when an edit leaves a syntax error (see @anvil/index). */
  checkSyntax?: SyntaxChecker;
  /** How to show a tool call example to the model (text protocol or JSON). */
  formatExample?: (call: { name: string; arguments: Record<string, unknown> }) => string;
  /**
   * Review a finished change (M4). Runs when the model says it is done, per
   * `agent.reviewer`; a rejection goes back to the model once.
   */
  review?: ReviewHook;
}

export interface ReviewRequest {
  /** What the user asked for in this turn. */
  request: string;
  /** Every successful change of the turn, in order. */
  diffs: readonly FileDiff[];
  /** The checkpoint taken before the turn's first change, if any. */
  checkpoint?: Checkpoint;
}

export interface ReviewOutcome {
  approved: boolean;
  /** The reviewer's findings, shown to the model and the user. */
  report: string;
}

export type ReviewHook = (
  request: ReviewRequest,
  context: { signal: AbortSignal; onOutput?: (chunk: string) => void },
) => Promise<ReviewOutcome>;

/** The internal tool that carries a review in the history; never offered to the model. */
export const REVIEW_TOOL = 'review_changes';

/** "auto" reviews changes bigger than this, or to more than one file. */
const REVIEW_LINES = 40;

/** A checkpoint taken before a turn that changed files; /undo restores these. */
export interface TurnCheckpoint {
  turn: number;
  prompt: string;
  checkpoint: Checkpoint;
}

const ACTION_ANNOUNCED =
  /(\b(I('ll| will| am going to)|let me|let's|now I('ll| will)|next,? I('ll| will))\b[^.!?\n]{0,120}[.:]?\s*$)|:\s*$/i;
const MAX_NUDGES = 2;

export const PLAN_MODE_NOTE =
  '[Plan mode: you can read and search, but changing files and running commands are blocked until the user approves a plan. Investigate as needed, then reply with a short numbered plan: which files you will change and how, and how you will check the result.]';

/** Commands that run a test suite, so a later automatic test run is not needed. */
const TEST_COMMAND = /\b(test|tests|pytest|vitest|jest|mocha|rspec|phpunit)\b/;

function isTestRun(call: ToolCall): boolean {
  if (call.name === 'run_tests') return true;
  const command = call.arguments['command'];
  return call.name === 'run_command' && typeof command === 'string' && TEST_COMMAND.test(command);
}

/** A final answer that says files were changed. */
const CLAIMS_CHANGES =
  /\b(I('ve| have)|has been|have been|was|were)\s+(successfully\s+)?(added|updated|modified|changed|created|written|implemented|fixed|refactored|removed)\b|^\s*[-*]?\s*(Added|Updated|Modified|Changed|Created|Wrote|Implemented|Fixed|Refactored)\b/im;
/** A fenced code block of at least two lines. */
const CODE_BLOCK = /```[^\n]*\n[^\n]*\n[\s\S]*?```/;
const QUESTION =
  /^(how|what|why|when|where|which|who|can|could|should|would|is|are|does|do|explain)\b|\?\s*$/i;
const CHANGE_REQUEST =
  /\b(add|implement|fix|create|write|update|change|refactor|rename|remove|delete|make|build|convert|replace|move)\b/i;

/**
 * Weak models often answer a change request with code in the reply, or claim
 * changes they never made. Returns a correction, or undefined if the answer
 * looks honest.
 */
export function unappliedChangeNudge(
  request: string,
  answer: string,
  filesChanged: number,
): string | undefined {
  if (filesChanged > 0) return undefined;
  const claims = CLAIMS_CHANGES.test(answer);
  const wantsChange = CHANGE_REQUEST.test(request) && !QUESTION.test(request.trim());
  const codeInstead = wantsChange && CODE_BLOCK.test(answer);
  if (!claims && !codeInstead) return undefined;
  return [
    claims
      ? 'Your answer says files were changed, but no file was changed in this task.'
      : 'You wrote code in your reply, but no file was changed. Code in a reply is not saved.',
    'Apply the change now with edit_file (or write_file for a new file), then check it.',
    'If no change is needed, say so plainly instead.',
  ].join(' ');
}

function defaultExample(call: { name: string; arguments: Record<string, unknown> }): string {
  return JSON.stringify({ name: call.name, arguments: call.arguments });
}

export class Agent {
  readonly messages: Message[];
  readonly session: SessionState = { filesRead: new Set() };
  readonly turnCheckpoints: TurnCheckpoint[] = [];
  readonly counter = new TokenCounter();
  private readonly guidance: string[] = [];
  private readonly toolsByName: Map<string, AnyTool>;
  private readonly specs: ToolSpec[];
  private turn = 0;
  /** Prompt tokens of the last request, as reported by the server or estimated. */
  lastContextTokens = 0;
  /** Files changed by tools in the current turn. */
  private filesChanged = 0;
  /** Successful file changes since the tests last ran in this turn. */
  private untestedWrites = 0;
  /** Successful changes of the current turn, for the reviewer. */
  private turnDiffs: FileDiff[] = [];
  private turnInput = '';

  constructor(private readonly options: AgentOptions) {
    this.messages = [{ role: 'system', content: options.systemPrompt }];
    this.toolsByName = new Map(options.tools.map((t) => [t.name, t]));
    this.specs = options.tools.map(toolSpec);
    if (options.review) this.toolsByName.set(REVIEW_TOOL, this.reviewTool(options.review));
  }

  get profile(): ModelProfile {
    return this.options.profile;
  }

  /** Queue guidance typed by the user while the agent is working. */
  inject(text: string): void {
    this.guidance.push(text);
  }

  /**
   * Summarise older history to free context (automatic when the window
   * fills, or /compact). Returns undefined when there is too little to
   * summarise.
   */
  async compact(signal: AbortSignal, keepFraction = 0.35): Promise<CompactionResult | undefined> {
    const prompt = this.options.compactPrompt;
    if (!prompt) return undefined;
    const budget = contextBudget(this.options.profile);
    const plan = planCompaction(this.messages, this.counter, budget.inputTokens, keepFraction);
    if (!plan) return undefined;
    const result = await compactHistory({
      messages: this.messages,
      plan,
      provider: this.options.provider,
      model: this.options.model,
      profile: this.options.profile,
      prompt,
      counter: this.counter,
      signal,
    });
    this.messages.splice(0, this.messages.length, ...result.messages);
    return result;
  }

  /** Replace the system prompt, e.g. after the project instructions changed. */
  setSystemPrompt(text: string): void {
    this.messages[0] = { role: 'system', content: text };
  }

  /**
   * Continue a saved conversation: replaces the history after the system
   * prompt. Files the model read before are not trusted to be unchanged, so
   * it has to read them again before editing.
   */
  restore(history: readonly Message[], checkpoints: readonly TurnCheckpoint[] = []): void {
    this.messages.splice(1, this.messages.length, ...history.filter((m) => m.role !== 'system'));
    this.turnCheckpoints.splice(0, this.turnCheckpoints.length, ...checkpoints);
    this.turn = this.messages.filter((m) => m.role === 'user').length;
    this.session.filesRead.clear();
    delete this.session.todos;
  }

  /** 'plan' blocks writes and commands until the user approves a plan. */
  get mode(): AgentMode {
    return this.options.policy.mode;
  }

  set mode(mode: AgentMode) {
    this.options.policy.mode = mode;
  }

  /** Names of the tools offered to the model. */
  get toolNames(): string[] {
    return this.specs.map((spec) => spec.name);
  }

  /** Estimated tokens by part of the prompt, for /context. */
  contextBreakdown(): { system: number; tools: number; conversation: number } {
    const [system, ...rest] = this.messages;
    return {
      system: system ? this.counter.estimateMessages([system]) : 0,
      tools: this.counter.estimateTools(this.specs),
      conversation: this.counter.estimateMessages(rest),
    };
  }

  /** Forget the conversation (keeps the system prompt). */
  clear(): void {
    this.messages.splice(1);
    this.session.filesRead.clear();
    delete this.session.todos;
  }

  /** The model's current task list, if it keeps one. */
  get todos(): readonly TodoItem[] {
    return this.session.todos ?? [];
  }

  async *run(input: string, signal: AbortSignal): AsyncGenerator<AgentEvent> {
    this.turn++;
    this.filesChanged = 0;
    this.untestedWrites = 0;
    this.turnDiffs = [];
    this.turnInput = input;
    // Plan mode is announced in the turn, not the system prompt, so toggling
    // it does not invalidate the server's prompt cache.
    this.messages.push({
      role: 'user',
      content: this.options.policy.mode === 'plan' ? `${PLAN_MODE_NOTE}\n\n${input}` : input,
    });
    const guard = new LoopGuard();
    const maxSteps = this.options.config.agent.max_steps;
    let checkpointed = false;
    let nudges = 0;
    let todosNudged = false;
    const todosAtStart = this.session.todos;
    let verifyRounds = 0;
    let reviewed = false;
    let testsFailing = false;
    const ensureCheckpoint = () => {
      if (checkpointed || !this.options.checkpoints || !this.options.config.checkpoints.enabled)
        return undefined;
      checkpointed = true;
      return this.takeCheckpoint(input);
    };

    for (let step = 1; ; step++) {
      if (signal.aborted) {
        yield { type: 'turn_end', reason: 'aborted' };
        return;
      }
      if (step > maxSteps) {
        yield {
          type: 'turn_end',
          reason: 'max_steps',
          message: `Stopped after ${maxSteps} steps. Say "continue" to keep going.`,
        };
        return;
      }
      while (this.guidance.length > 0) {
        this.messages.push({
          role: 'user',
          content: `Guidance from the user while you work: ${this.guidance.shift()!}`,
        });
      }
      if (step === Math.floor(maxSteps * 0.8)) {
        this.messages.push({
          role: 'user',
          content: `Note: you have used ${step} of ${maxSteps} steps. Finish the most important part and summarise what remains.`,
        });
      }

      yield { type: 'step_start', step };
      const budget = contextBudget(this.options.profile);
      let fitted = fitToContext(this.messages, this.specs, budget, this.counter);
      if (fitted.estimatedTokens > budget.inputTokens * 0.9 && this.options.compactPrompt) {
        // Hiding old results was not enough: summarise the older history.
        yield {
          type: 'notice',
          level: 'info',
          message: 'Context is full; summarising older history…',
        };
        try {
          const result = await this.compact(signal);
          if (result) {
            yield {
              type: 'compacted',
              beforeTokens: result.beforeTokens,
              afterTokens: result.afterTokens,
            };
            fitted = fitToContext(this.messages, this.specs, budget, this.counter);
          }
        } catch (error) {
          if (signal.aborted) {
            yield { type: 'turn_end', reason: 'aborted' };
            return;
          }
          yield {
            type: 'notice',
            level: 'warn',
            message: `Could not summarise: ${errorMessage(error)}`,
          };
        }
      }
      if (fitted.stubbed > 0) {
        yield {
          type: 'notice',
          level: 'info',
          message: `Context nearly full: hid ${fitted.stubbed} old tool result(s).`,
        };
      }

      let text = '';
      const calls: ToolCall[] = [];
      const callErrors: Array<{ raw: string; error: string }> = [];
      let stopReason = 'end_turn';
      let replay: ProviderReplay | undefined;
      let reportedTokens = 0;
      // In text mode, prose after a finished tool call is the model guessing
      // what the tool will return. End the reply there and run the calls.
      // Leaving the loop closes the stream, so the server stops generating.
      const cutAfterCalls = this.options.profile.toolMode === 'text';
      try {
        stream: for await (const event of this.options.provider.chat(
          {
            model: this.options.model,
            messages: fitted.messages,
            tools: this.specs,
            profile: this.options.profile,
          },
          signal,
        )) {
          switch (event.type) {
            case 'text':
              if (cutAfterCalls && calls.length > 0 && event.delta.trim() !== '') break stream;
              text += event.delta;
              yield event;
              break;
            case 'reasoning':
              yield event;
              break;
            case 'tool_call':
              calls.push(event.call);
              yield { type: 'tool_call', call: event.call };
              break;
            case 'tool_call_error':
              callErrors.push({ raw: event.raw, error: event.error });
              break;
            case 'usage':
              if (event.usage.inputTokens > 0) {
                this.counter.calibrate(fitted.estimatedTokens, event.usage.inputTokens);
                reportedTokens = event.usage.inputTokens;
              }
              yield { type: 'usage', usage: event.usage };
              break;
            case 'replay':
              replay = event.replay;
              break;
            case 'done':
              stopReason = event.stopReason;
              break;
          }
        }
      } catch (error) {
        if (signal.aborted || isAbortError(error)) {
          if (text.length > 0)
            this.messages.push({
              role: 'assistant',
              content: `${text}\n[interrupted by the user]`,
            });
          yield { type: 'turn_end', reason: 'aborted' };
          return;
        }
        yield { type: 'turn_end', reason: 'error', message: errorWithHint(error) };
        return;
      }
      this.lastContextTokens = reportedTokens > 0 ? reportedTokens : fitted.estimatedTokens;
      yield {
        type: 'context',
        tokens: this.lastContextTokens,
        window: this.options.profile.contextWindow,
        estimated: reportedTokens === 0,
      };

      if (stopReason === 'aborted') {
        if (text.length > 0)
          this.messages.push({ role: 'assistant', content: `${text}\n[interrupted by the user]` });
        yield { type: 'turn_end', reason: 'aborted' };
        return;
      }

      this.messages.push({
        role: 'assistant',
        content: text,
        ...(calls.length > 0 ? { toolCalls: calls } : {}),
        ...(replay ? { replay } : {}),
      });

      if (callErrors.length > 0 && calls.length === 0) {
        const first = callErrors[0]!;
        const verdict = guard.checkError(first.error);
        if (verdict.action === 'stop') {
          yield {
            type: 'turn_end',
            reason: 'stuck',
            message: `The model ${verdict.reason}. Give it more specific guidance.`,
          };
          return;
        }
        yield {
          type: 'notice',
          level: 'warn',
          message: `Could not parse a tool call: ${first.error}`,
        };
        this.messages.push({
          role: 'user',
          content: `Your tool call could not be used: ${first.error}\nWrite the tool call again in the correct format.${verdict.action === 'warn' ? ` ${verdict.note}` : ''}`,
        });
        continue;
      }

      if (calls.length === 0) {
        if (stopReason === 'max_tokens') {
          yield {
            type: 'notice',
            level: 'warn',
            message: 'The reply hit the output limit; asking the model to continue.',
          };
          this.messages.push({
            role: 'user',
            content: 'Your reply was cut off. Continue exactly where you stopped.',
          });
          continue;
        }
        const trimmed = text.trim();
        if (
          nudges < MAX_NUDGES &&
          (trimmed.length === 0 || ACTION_ANNOUNCED.test(trimmed.slice(-200)))
        ) {
          nudges++;
          this.messages.push({
            role: 'user',
            content:
              trimmed.length === 0
                ? 'Your reply was empty. Continue the task: call a tool, or give your final answer.'
                : 'You described what you will do but did not call a tool. Call the tool now. If the task is finished, give your final summary instead.',
          });
          continue;
        }
        const correction =
          nudges < MAX_NUDGES ? unappliedChangeNudge(input, trimmed, this.filesChanged) : undefined;
        if (correction) {
          nudges++;
          yield {
            type: 'notice',
            level: 'warn',
            message: 'No file was changed yet; asking the model to apply its change.',
          };
          this.messages.push({ role: 'user', content: correction });
          continue;
        }
        const unfinished = this.unfinishedTodos(todosAtStart);
        if (unfinished.length > 0 && !todosNudged) {
          todosNudged = true;
          yield {
            type: 'notice',
            level: 'info',
            message: 'The task list has unfinished items; asking the model to finish them.',
          };
          this.messages.push({
            role: 'user',
            content: `Your task list still has ${unfinished.length} unfinished item(s):\n${unfinished.map((item) => `- ${item.text}`).join('\n')}\nCarry on with them. If they are done or no longer needed, call update_todos to mark them, then give your final answer.`,
          });
          continue;
        }
        if (this.shouldVerify(signal) && (await this.canRunTests(signal))) {
          // The model says it is finished and files changed since the tests
          // last ran: run them, and send failures back (D-021).
          verifyRounds++;
          const call: ToolCall = {
            id: `verify_${this.turn}_${verifyRounds}`,
            name: 'run_tests',
            arguments: {},
          };
          this.attachToFinalAnswer(call);
          yield {
            type: 'notice',
            level: 'info',
            message: 'Checking the change: running the tests…',
          };
          yield { type: 'tool_call', call };
          const outcome = yield* this.runTool(call, signal, guard, ensureCheckpoint);
          if (outcome.stop) {
            yield { type: 'turn_end', ...outcome.stop };
            return;
          }
          const last = this.messages.at(-1);
          const failed = last?.role === 'tool' && last.isError === true;
          testsFailing = failed;
          if (failed && verifyRounds <= this.options.config.verify.max_rounds) {
            this.messages.push({
              role: 'user',
              content:
                'The tests fail after your change (see the run_tests result above). Fix the code so they pass, then call run_tests again. If a failure has nothing to do with your change, say so in your final answer instead.',
            });
            continue;
          }
          if (failed) {
            yield {
              type: 'notice',
              level: 'warn',
              message: `The tests still fail after ${verifyRounds} automatic check(s).`,
            };
          }
        }
        if (!reviewed && !testsFailing && this.shouldReview(signal)) {
          // A second opinion on a finished change (M4): problems go back once.
          reviewed = true;
          const call: ToolCall = { id: `review_${this.turn}`, name: REVIEW_TOOL, arguments: {} };
          this.attachToFinalAnswer(call);
          yield { type: 'notice', level: 'info', message: 'Reviewing the change…' };
          yield { type: 'tool_call', call };
          const outcome = yield* this.runTool(call, signal, guard, ensureCheckpoint);
          if (outcome.stop) {
            yield { type: 'turn_end', ...outcome.stop };
            return;
          }
          const last = this.messages.at(-1);
          if (last?.role === 'tool' && last.isError === true) {
            this.messages.push({
              role: 'user',
              content:
                'A reviewer checked your change and found problems (see the review_changes result above). Fix the ones that are real, then give your final answer. If a point is wrong, say why in your final answer instead.',
            });
            continue;
          }
        }
        yield { type: 'turn_end', reason: 'done' };
        return;
      }

      // Run the requested tools in order.
      let stop: { reason: TurnEndReason; message?: string } | undefined;
      for (const call of calls) {
        if (stop) {
          const skipped: ToolResult = {
            content: 'Skipped: an earlier action in this reply was not carried out.',
            isError: true,
          };
          this.pushResult(call, skipped);
          yield { type: 'tool_result', call, result: skipped, status: 'skipped' };
          continue;
        }
        const outcome = yield* this.runTool(call, signal, guard, ensureCheckpoint);
        if (outcome.stop) stop = outcome.stop;
      }
      if (stop) {
        yield { type: 'turn_end', ...stop };
        return;
      }
    }
  }

  private toolContext(signal: AbortSignal): ToolContext {
    return {
      root: this.options.sandbox.root,
      sandbox: this.options.sandbox,
      config: this.options.config,
      session: this.session,
      signal,
      resultBudgetChars: this.resultBudgetChars(),
      ...(this.options.askUser ? { askUser: this.options.askUser } : {}),
      ...(this.options.checkSyntax ? { checkSyntax: this.options.checkSyntax } : {}),
    };
  }

  /** Whether run_tests has a command to run here (preparing it has no side effects). */
  private async canRunTests(signal: AbortSignal): Promise<boolean> {
    const tool = this.toolsByName.get('run_tests');
    if (!tool) return false;
    try {
      return isToolAction(await tool.prepare({}, this.toolContext(signal)));
    } catch {
      return false;
    }
  }

  /** Open items of a task list the model wrote or changed during this turn. */
  private unfinishedTodos(atStart: SessionState['todos']): TodoItem[] {
    const todos = this.session.todos;
    if (!todos || todos === atStart || this.mode === 'plan') return [];
    return todos.filter((item) => item.status !== 'done');
  }

  /**
   * Add an automatic call to the model's final answer, so the history stays
   * well formed: every tool result follows the assistant message that made
   * the call.
   */
  private attachToFinalAnswer(call: ToolCall): void {
    const index = this.messages.findLastIndex((m) => m.role === 'assistant');
    const final = this.messages[index];
    if (!final || final.role !== 'assistant') return;
    this.messages[index] = { ...final, toolCalls: [...(final.toolCalls ?? []), call] };
  }

  private shouldReview(signal: AbortSignal): boolean {
    const setting = this.options.config.agent.reviewer;
    if (!this.options.review || setting === 'never' || signal.aborted) return false;
    if (this.options.policy.mode === 'plan' || this.turnDiffs.length === 0) return false;
    if (setting === 'always') return true;
    const files = new Set(this.turnDiffs.map((d) => d.path)).size;
    const lines = this.turnDiffs.reduce((sum, d) => sum + d.added + d.removed, 0);
    return files > 1 || lines > REVIEW_LINES;
  }

  private reviewTool(review: ReviewHook): AnyTool {
    return defineTool({
      name: REVIEW_TOOL,
      description: "Review the current turn's changes (run by Anvil, not the model).",
      input: z.object({}),
      kind: 'read',
      tier: 'core',
      prepare: (_input, ctx) =>
        Promise.resolve({
          preview: { title: 'Review the change' },
          writes: false,
          run: async () => {
            const checkpoint = this.turnCheckpoints.findLast((t) => t.turn === this.turn);
            const outcome = await review(
              {
                request: this.turnInput,
                diffs: this.turnDiffs,
                ...(checkpoint ? { checkpoint: checkpoint.checkpoint } : {}),
              },
              // runTool sets onOutput on this context before calling run().
              { signal: ctx.signal, ...(ctx.onOutput ? { onOutput: ctx.onOutput } : {}) },
            );
            return {
              content: outcome.report,
              summary: outcome.approved ? 'approved' : 'changes requested',
              ...(outcome.approved ? {} : { isError: true }),
            };
          },
        }),
    });
  }

  private shouldVerify(signal: AbortSignal): boolean {
    return (
      this.untestedWrites > 0 &&
      this.options.config.verify.enabled &&
      this.toolsByName.has('run_tests') &&
      this.options.policy.mode !== 'plan' &&
      !signal.aborted
    );
  }

  private async takeCheckpoint(prompt: string): Promise<Checkpoint | undefined> {
    const label = `before: ${prompt.replace(/\s+/g, ' ').slice(0, 72)}`;
    const checkpoint = await this.options.checkpoints!.create(label);
    this.turnCheckpoints.push({ turn: this.turn, prompt, checkpoint });
    return checkpoint;
  }

  private pushResult(call: ToolCall, result: ToolResult): void {
    this.messages.push({
      role: 'tool',
      toolCallId: call.id,
      name: call.name,
      content: result.content,
      ...(result.isError ? { isError: true } : {}),
    });
  }

  private resultBudgetChars(): number {
    const chars = this.options.profile.contextWindow * 3.5 * 0.25;
    return Math.round(Math.min(40_000, Math.max(4_000, chars)));
  }

  private async *runTool(
    call: ToolCall,
    signal: AbortSignal,
    guard: LoopGuard,
    ensureCheckpoint: () => Promise<Checkpoint | undefined> | undefined,
  ): AsyncGenerator<AgentEvent, { stop?: { reason: TurnEndReason; message?: string } }> {
    const finish = (result: ToolResult, status: ToolStatus): AgentEvent => {
      const bounded = {
        ...result,
        content: truncateMiddle(result.content, this.resultBudgetChars()),
      };
      this.pushResult(call, bounded);
      return { type: 'tool_result', call, result: bounded, status };
    };

    const tool = this.toolsByName.get(call.name);
    if (!tool) {
      yield finish({ content: `Unknown tool ${call.name}.`, isError: true }, 'error');
      return {};
    }

    const repeat = guard.checkCall(call);
    if (repeat.action === 'stop') {
      yield finish(
        { content: 'Not run: this exact call has been repeated too many times.', isError: true },
        'skipped',
      );
      return {
        stop: {
          reason: 'stuck',
          message: `The model ${repeat.reason}. Tell it what to do differently.`,
        },
      };
    }

    const parsed = tool.input.safeParse(call.arguments);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.length > 0 ? i.path.join('.') : 'arguments'}: ${i.message}`)
        .join('; ');
      const example = tool.example
        ? `\nExample:\n${(this.options.formatExample ?? defaultExample)({ name: tool.name, arguments: tool.example })}`
        : '';
      yield finish(
        { content: `Invalid arguments for ${tool.name}: ${issues}.${example}`, isError: true },
        'error',
      );
      return {};
    }

    const ctx = this.toolContext(signal);

    let prepared;
    try {
      prepared = await tool.prepare(parsed.data, ctx);
    } catch (error) {
      yield finish(
        { content: `${tool.name} failed: ${errorMessage(error)}`, isError: true },
        'error',
      );
      return {};
    }
    if (!isToolAction(prepared)) {
      const guarded = this.applyGuard(prepared, guard, repeat);
      yield finish(guarded.result, prepared.isError ? 'error' : 'ok');
      return guarded.stop ? { stop: guarded.stop } : {};
    }

    const decision = this.options.policy.decide(tool, prepared);
    if (decision.level === 'deny') {
      yield finish({ content: `Not allowed: ${decision.reason}.`, isError: true }, 'denied');
      return {};
    }
    if (decision.level === 'ask') {
      const key = this.options.policy.permissionKey(tool, prepared);
      const answer = await this.options.approver({
        toolName: tool.name,
        preview: prepared.preview,
        reason: decision.reason,
        permissionKey: key,
      });
      if (signal.aborted) {
        yield finish({ content: 'Not run: the user interrupted.', isError: true }, 'skipped');
        return { stop: { reason: 'aborted' } };
      }
      if (answer.kind === 'always') this.options.policy.allowForSession(key);
      if (answer.kind === 'no') {
        if (answer.feedback?.trim()) {
          yield finish(
            {
              content: `The user declined this action and said: ${answer.feedback.trim()}`,
              isError: true,
            },
            'denied',
          );
          return {};
        }
        yield finish({ content: 'The user declined this action.', isError: true }, 'denied');
        return {
          stop: { reason: 'denied', message: 'Action declined. Tell Anvil what to do instead.' },
        };
      }
    }

    if (prepared.writes) {
      try {
        const checkpoint = await ensureCheckpoint();
        if (checkpoint) yield { type: 'checkpoint', checkpoint };
      } catch (error) {
        yield {
          type: 'notice',
          level: 'warn',
          message: `Could not create a checkpoint: ${errorMessage(error)}`,
        };
      }
    }

    const outputs: AgentEvent[] = [];
    let wake: (() => void) | undefined;
    ctx.onOutput = (chunk) => {
      outputs.push({ type: 'tool_output', callId: call.id, chunk });
      wake?.();
    };
    let result: ToolResult | undefined;
    let failure: unknown;
    const running = prepared.run().then(
      (r) => {
        result = r;
      },
      (error: unknown) => {
        failure = error;
      },
    );
    // Relay streamed output while the tool runs.
    let done = false;
    void running.finally(() => {
      done = true;
      wake?.();
    });
    while (!done || outputs.length > 0) {
      if (outputs.length > 0) {
        yield outputs.shift()!;
        continue;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
        if (done || outputs.length > 0) resolve();
      });
      wake = undefined;
    }

    if (failure !== undefined || !result) {
      yield finish(
        { content: `${tool.name} failed: ${errorMessage(failure)}`, isError: true },
        'error',
      );
      return {};
    }
    if (prepared.writes && !result.isError) guard.noteWrite();
    // A failed result can still carry changes (a sub-agent that stopped half way).
    if (result.diffs && result.diffs.length > 0) {
      this.filesChanged += result.diffs.length;
      this.turnDiffs.push(...result.diffs);
      if (!result.tested) this.untestedWrites++;
    }
    if (isTestRun(call)) this.untestedWrites = 0;
    const guarded = this.applyGuard(result, guard, repeat);
    yield finish(guarded.result, result.isError ? 'error' : 'ok');
    if (signal.aborted) return { stop: { reason: 'aborted' } };
    return guarded.stop ? { stop: guarded.stop } : {};
  }

  /**
   * Add loop-guard warnings to a result the model will read, and decide
   * whether the same error has come back often enough to stop the turn.
   */
  private applyGuard(
    result: ToolResult,
    guard: LoopGuard,
    repeat: GuardVerdict,
  ): { result: ToolResult; stop?: { reason: TurnEndReason; message: string } } {
    const notes: string[] = [];
    if (repeat.action === 'warn') notes.push(repeat.note);
    if (result.isError) {
      const verdict = guard.checkError(result.content);
      if (verdict.action === 'stop') {
        return {
          result,
          stop: {
            reason: 'stuck',
            message: `The model ${verdict.reason}. Tell it what to do differently.`,
          },
        };
      }
      if (verdict.action === 'warn') notes.push(verdict.note);
    }
    return {
      result:
        notes.length > 0
          ? { ...result, content: `${result.content}\n\n${notes.join('\n')}` }
          : result,
    };
  }
}
