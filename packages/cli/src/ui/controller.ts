import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initPrompt } from '@anvil/agents';
import {
  BRAND,
  errorMessage,
  type AgentEvent,
  type AgentMode,
  type Message,
  type ApprovalAnswer,
  type ApprovalRequest,
  type ToolCall,
  type ToolResult,
  type ToolStatus,
} from '@anvil/core';
import { formatTodos } from '@anvil/tools';
import type { AgentSession } from '../session.js';
import type { Tracer } from '../trace.js';
import { describeCall, formatTokens, turnEndText } from './format.js';

/**
 * UI state machine for the interactive session, kept free of React so it can
 * be tested directly. The Ink components only render snapshots of this state
 * and forward key presses.
 *
 * Transcript entries flow through two lists: `live` holds entries that can
 * still change (streaming text, running tools); once an entry and everything
 * before it is final it moves to `done`, which the UI prints once into the
 * terminal's scrollback (Ink <Static>).
 */

export type Entry =
  | { id: number; kind: 'user'; text: string; guidance?: boolean }
  | { id: number; kind: 'assistant'; text: string; final: boolean }
  | { id: number; kind: 'reasoning'; text: string; final: boolean }
  | {
      id: number;
      kind: 'tool';
      call: ToolCall;
      output: string;
      status: 'pending' | 'running' | ToolStatus;
      result?: ToolResult;
    }
  | { id: number; kind: 'notice'; level: 'info' | 'warn' | 'error'; text: string }
  | { id: number; kind: 'help'; lines: string[] };

/** An entry before it gets its id. (Omit<> on a union is not distributive.) */
export type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, 'id'> : never) : never;

export interface UiState {
  done: Entry[];
  live: Entry[];
  running: boolean;
  approval?: ApprovalRequest;
  question?: string;
  /** Show full tool output and diffs instead of the clipped view. */
  verbose: boolean;
  /** 'plan': the agent investigates and proposes; writes and commands are blocked. */
  mode: AgentMode;
  contextTokens: number;
  contextEstimated: boolean;
  step: number;
  exiting: boolean;
}

const PLAN_MODE_PREFIX = /^\[Plan mode: [^\n]*\]\n\n/;
const CARRY_OUT_PLAN = 'The user approved your plan. Carry it out now, step by step.';

export const COMMANDS: Array<[string, string]> = [
  ['/help', 'show commands and keys'],
  ['/init', 'explore the project and write ANVIL.md for future sessions'],
  ['/undo', 'restore files to before the last turn that changed them'],
  ['/clear', 'start a new conversation (files are not touched)'],
  ['/context', 'show how full the context window is (alias /cost)'],
  ['/compact', 'summarise older history to free context'],
  ['/plan [task]', 'plan mode: investigate and propose a plan, no changes (also Shift+Tab)'],
  ['/act', 'leave plan mode; after a plan, carry it out'],
  ['/map', 'rebuild and show the repo map in the system prompt'],
  ['/todos', "show the model's task list"],
  ['/skills', 'list the skills the model can load'],
  ['/mcp', 'list MCP servers and their tools'],
  ['/model', 'show the model and its profile'],
  ['/verbose', 'toggle full tool output (also Ctrl+O)'],
  ['/exit', 'quit (also Ctrl+D, or Ctrl+C twice)'],
];

export const KEYS: Array<[string, string]> = [
  ['Enter', 'send; while the agent works, sends guidance it reads before its next step'],
  ['Esc', 'interrupt the agent'],
  ['Ctrl+O', 'toggle full tool output'],
  ['Shift+Tab', 'switch between plan mode and making changes'],
  ['↑ / ↓', 'input history'],
  ['\\ + Enter', 'new line'],
];

export class UiController {
  private state: UiState;
  private readonly listeners = new Set<() => void>();
  private nextId = 1;
  private abort?: AbortController;
  private resolveApproval?: (answer: ApprovalAnswer) => void;
  private resolveQuestion?: (answer: string) => void;
  private pendingNotes: string[] = [];
  private turnPromise?: Promise<void>;
  /** The last turn ended with a plan, so /act should carry it out. */
  private planReady = false;
  /** Work a turn must wait for, e.g. rebuilding the repo map after /clear. */
  private background?: Promise<void>;

  private readonly tracer: Tracer | undefined;
  private readonly onTurnEnd: (() => void) | undefined;

  constructor(
    private readonly session: AgentSession,
    options: { tracer?: Tracer; onTurnEnd?: () => void } = {},
  ) {
    this.tracer = options.tracer;
    this.onTurnEnd = options.onTurnEnd;
    this.state = {
      done: [],
      live: [],
      running: false,
      verbose: false,
      mode: session.agent.mode,
      contextTokens: 0,
      contextEstimated: true,
      step: 0,
      exiting: false,
    };
  }

  // --- store interface (useSyncExternalStore) ---

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): UiState => this.state;

  private set(patch: Partial<UiState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  get model(): string {
    return this.session.choice.model;
  }

  get contextWindow(): number {
    return this.session.choice.profile.contextWindow;
  }

  // --- callbacks handed to the agent ---

  approver = (request: ApprovalRequest): Promise<ApprovalAnswer> =>
    new Promise((resolve) => {
      this.resolveApproval = resolve;
      this.set({ approval: request });
    });

  askUser = (question: string): Promise<string> =>
    new Promise((resolve) => {
      this.resolveQuestion = resolve;
      this.set({ question });
    });

  answerApproval(answer: ApprovalAnswer): void {
    const resolve = this.resolveApproval;
    if (!resolve) return;
    this.resolveApproval = undefined;
    this.set({ approval: undefined });
    resolve(answer);
  }

  // --- user actions ---

  /** Text submitted from the input box. Returns false if it was not accepted. */
  submit(raw: string): boolean {
    const text = raw.trim();
    if (this.resolveQuestion) {
      const resolve = this.resolveQuestion;
      this.resolveQuestion = undefined;
      this.push({ kind: 'user', text: text || '(no answer)' });
      this.set({ question: undefined });
      resolve(text || '(The user did not answer.)');
      return true;
    }
    if (text === '') return false;
    if (text.startsWith('/')) return this.command(text);
    if (this.state.running) {
      this.session.agent.inject(text);
      this.push({ kind: 'user', text, guidance: true });
      return true;
    }
    this.turnPromise = this.runTurn(text);
    return true;
  }

  interrupt(): void {
    if (!this.state.running) return;
    this.abort?.abort();
    this.answerApproval({ kind: 'no' });
    if (this.resolveQuestion) {
      const resolve = this.resolveQuestion;
      this.resolveQuestion = undefined;
      this.set({ question: undefined });
      resolve('(The user interrupted instead of answering.)');
    }
  }

  /** Print informational lines (e.g. the startup banner). */
  showLines(lines: string[]): void {
    this.push({ kind: 'help', lines });
  }

  /** Show a resumed conversation: requests, answers and tool calls, compactly. */
  replay(history: readonly Message[]): void {
    const results = new Map<string, Message>();
    for (const m of history) if (m.role === 'tool') results.set(m.toolCallId, m);
    for (const m of history) {
      if (m.role === 'user') {
        const text = m.content
          .replace(PLAN_MODE_PREFIX, '')
          .replace(/^(\[Note: [^\n]*\]\n)+\n?/, '');
        if (text.startsWith('Guidance from the user while you work: ')) {
          this.push({ kind: 'user', text: text.slice(39), guidance: true });
        } else if (!isAgentNudge(text)) {
          this.push({ kind: 'user', text });
        }
      } else if (m.role === 'assistant') {
        const text = m.content.trim();
        if (text) this.push({ kind: 'assistant', text, final: true });
        for (const call of m.toolCalls ?? []) {
          const result = results.get(call.id);
          this.push({
            kind: 'tool',
            call,
            output: '',
            status: result?.role === 'tool' && result.isError ? 'error' : 'ok',
            ...(result
              ? {
                  result: {
                    content: result.content,
                    isError: result.role === 'tool' && result.isError === true,
                  },
                }
              : {}),
          });
        }
      }
    }
  }

  toggleVerbose(): void {
    this.set({ verbose: !this.state.verbose });
    this.notice('info', this.state.verbose ? 'Full tool output on.' : 'Full tool output off.');
  }

  exit(): void {
    this.interrupt();
    this.set({ exiting: true });
  }

  /** Switch between plan mode and act mode (Shift+Tab). */
  toggleMode(): void {
    if (this.state.running) return;
    this.setMode(this.session.agent.mode === 'plan' ? 'act' : 'plan');
    this.notice(
      'info',
      this.session.agent.mode === 'plan'
        ? 'Plan mode: Anvil will investigate and propose a plan without changing anything.'
        : 'Anvil can make changes again.',
    );
  }

  private setMode(mode: AgentMode): void {
    this.session.agent.mode = mode;
    this.set({ mode });
  }

  /** Resolves when the current turn (if any) has finished. */
  async idle(): Promise<void> {
    await this.background;
    await this.turnPromise;
  }

  // --- slash commands ---

  private command(text: string): boolean {
    const [name = ''] = text.split(/\s+/, 1);
    const arg = text.slice(name.length).trim();
    const busy = (): boolean => {
      this.notice('warn', `${name} is not available while the agent is working. Press Esc first.`);
      return false;
    };
    switch (name) {
      case '/help':
      case '/?':
        this.push({
          kind: 'help',
          lines: [
            ...COMMANDS.map(([c, d]) => `${c.padEnd(13)} ${d}`),
            '',
            ...KEYS.map(([k, d]) => `${k.padEnd(13)} ${d}`),
          ],
        });
        return true;
      case '/exit':
      case '/quit':
        this.exit();
        return true;
      case '/verbose':
        this.toggleVerbose();
        return true;
      case '/model': {
        const p = this.session.choice.profile;
        this.notice(
          'info',
          `${this.session.choice.model} via ${this.session.choice.providerId}: context ${p.contextWindow}, ` +
            `max output ${p.maxOutputTokens}, temperature ${p.temperature}, tools ${p.toolMode}, tier ${p.tier}. ` +
            (this.session.multiAgent
              ? 'Multi-agent: the agent delegates to web, backend and game specialists.'
              : 'Single agent (agent.multi_agent turns on specialists).'),
        );
        return true;
      }
      case '/context':
      case '/cost':
      case '/tokens': {
        const agent = this.session.agent;
        const parts = agent.contextBreakdown();
        const estimate = parts.system + parts.tools + parts.conversation;
        // The server's count from the last step, when there was one, is more accurate.
        const used = this.state.contextTokens > 0 ? this.state.contextTokens : estimate;
        const pct = Math.round((used / this.contextWindow) * 100);
        const est =
          this.state.contextTokens > 0 && !this.state.contextEstimated ? '' : ' (estimated)';
        const map = this.session.repoMap
          ? ` (repo map ${formatTokens(agent.counter.estimate(this.session.repoMap.text))})`
          : '';
        this.notice(
          'info',
          `Context: ${formatTokens(used)} of ${formatTokens(this.contextWindow)} tokens (${pct}%)${est}. ` +
            `System prompt ${formatTokens(parts.system)}${map}, tools ${formatTokens(parts.tools)}, ` +
            `conversation ${formatTokens(parts.conversation)} in ${agent.messages.length - 1} messages. ` +
            'Local models cost nothing per token.',
        );
        return true;
      }
      case '/plan': {
        if (this.state.running) return busy();
        this.setMode('plan');
        if (arg) this.turnPromise = this.runTurn(arg);
        else
          this.notice(
            'info',
            'Plan mode: Anvil will investigate and propose a plan without changing anything. /act to leave.',
          );
        return true;
      }
      case '/act': {
        if (this.state.running) return busy();
        const carryOut = this.planReady && this.session.agent.mode === 'plan';
        this.setMode('act');
        if (carryOut) this.turnPromise = this.runTurn(CARRY_OUT_PLAN, '/act');
        else this.notice('info', 'Anvil can make changes again.');
        return true;
      }
      case '/mcp': {
        const mcp = this.session.mcp;
        this.notice(
          'info',
          mcp.status.length === 0
            ? 'No MCP servers. Add one under [mcp.servers.<name>] in ~/.anvil/config.toml (see docs/configuration.md).'
            : mcp.status
                .map(
                  (s, i) =>
                    `${mcp.describe()[i]}${s.ok && s.tools.length > 0 ? `\n  ${s.tools.join(', ')}` : ''}`,
                )
                .join('\n'),
        );
        return true;
      }
      case '/skills': {
        const skills = this.session.skills;
        this.notice(
          'info',
          skills.length === 0
            ? 'No skills. Add one as .anvil/skills/<name>/SKILL.md (or in ~/.anvil/skills) with a name and description in its front matter.'
            : `Skills:\n${skills.map((s) => `${s.name} (${s.source}): ${s.description}`).join('\n')}`,
        );
        return true;
      }
      case '/todos': {
        const todos = this.session.agent.todos;
        this.notice(
          'info',
          todos.length === 0
            ? 'The model has not made a task list in this conversation.'
            : `Task list:\n${formatTodos(todos)}`,
        );
        return true;
      }
      case '/map':
        if (this.state.running) return busy();
        this.background = this.showMap();
        return true;
      case '/clear':
        if (this.state.running) return busy();
        this.session.agent.clear();
        this.pendingNotes = [];
        this.set({ contextTokens: 0, step: 0 });
        this.notice(
          'info',
          'Started a new conversation. Your files are unchanged; use /undo to revert edits.',
        );
        // Files may have changed since the map was built.
        this.background = this.session.rebuildRepoMap().then(
          () => undefined,
          () => undefined,
        );
        return true;
      case '/undo':
        if (this.state.running) return busy();
        void this.undo();
        return true;
      case '/compact':
        if (this.state.running) return busy();
        this.turnPromise = this.compactNow();
        return true;
      case '/init':
        if (this.state.running) return busy();
        this.turnPromise = this.init();
        return true;
      default:
        this.notice('warn', `Unknown command ${name}. Type /help for the list.`);
        return false;
    }
  }

  private async compactNow(): Promise<void> {
    this.abort = new AbortController();
    this.set({ running: true });
    this.notice('info', 'Summarising older history…');
    try {
      const result = await this.session.agent.compact(this.abort.signal, 0.2);
      if (!result) this.notice('info', 'Nothing to summarise yet.');
      else
        this.apply({
          type: 'compacted',
          beforeTokens: result.beforeTokens,
          afterTokens: result.afterTokens,
        });
      this.onTurnEnd?.();
    } catch (error) {
      this.notice('warn', `Could not summarise: ${errorMessage(error)}`);
    } finally {
      this.abort = undefined;
      this.set({ running: false });
    }
  }

  private async showMap(): Promise<void> {
    let map;
    try {
      map = await this.session.rebuildRepoMap();
    } catch (error) {
      this.notice('warn', `Could not build the repo map: ${(error as Error).message}`);
      return;
    }
    if (!map) {
      this.notice(
        'info',
        this.session.index.size === 0
          ? 'No repo map: no supported source files were found.'
          : 'No repo map: it is disabled in the config, or the context window is too small.',
      );
      return;
    }
    const tokens = formatTokens(this.session.agent.counter.estimate(map.text));
    this.push({
      kind: 'help',
      lines: [
        `Repo map: ${tokens} tokens (budget ${formatTokens(map.budgetTokens)}) from ${map.files} source files, built in ${(map.millis / 1000).toFixed(1)}s.`,
        'It is part of the system prompt; the agent can also call find_symbol.',
        '',
        ...map.text.split('\n'),
      ],
    });
  }

  private async init(): Promise<void> {
    const path = join(this.session.sandbox.root, BRAND.instructionsFile);
    const existing = await readFile(path, 'utf8').then(
      (text) => text,
      () => undefined,
    );
    await this.runTurn(initPrompt(existing), '/init');
    const sources = await this.session.reloadInstructions();
    if (sources.includes(path)) {
      this.notice(
        'info',
        `Loaded ${BRAND.instructionsFile} into this session's instructions. Review and edit it freely.`,
      );
    }
  }

  private async undo(): Promise<void> {
    const store = this.session.checkpoints;
    const last = this.session.agent.turnCheckpoints.at(-1);
    if (!store) {
      this.notice('warn', 'Checkpoints are disabled in your config, so there is nothing to undo.');
      return;
    }
    if (!last) {
      this.notice('info', 'Nothing to undo: no turn in this session has changed files.');
      return;
    }
    try {
      const changed = await store.changedSince(last.checkpoint.id);
      await store.restore(last.checkpoint.id);
      this.session.agent.turnCheckpoints.pop();
      // Restored files no longer match what the model read.
      this.session.agent.session.filesRead.clear();
      const files = changed.length > 0 ? changed.join(', ') : 'no files had changed';
      this.pendingNotes.push(
        `The user undid the file changes from their request "${oneLineQuote(last.prompt)}" (restored: ${files}). Read files again before editing them.`,
      );
      this.notice('info', `Restored files to before "${oneLineQuote(last.prompt)}": ${files}.`);
    } catch (error) {
      this.notice('error', `Undo failed: ${errorMessage(error)}`);
    }
  }

  // --- running a turn ---

  private async runTurn(text: string, display = text): Promise<void> {
    this.push({ kind: 'user', text: display });
    const notes = this.pendingNotes.splice(0);
    const input =
      notes.length > 0 ? `${notes.map((n) => `[Note: ${n}]`).join('\n')}\n\n${text}` : text;
    this.abort = new AbortController();
    this.set({ running: true, step: 0 });
    try {
      // The system prompt must not change mid-turn.
      await this.background;
      for await (const event of this.session.agent.run(input, this.abort.signal)) {
        this.tracer?.event(event);
        this.apply(event);
      }
    } catch (error) {
      this.notice('error', errorMessage(error));
    } finally {
      this.tracer?.turnEnd(this.session.agent.messages);
      try {
        this.onTurnEnd?.();
      } catch (error) {
        this.notice('warn', `Could not save the session: ${errorMessage(error)}`);
      }
      this.finalizeAll();
      this.abort = undefined;
      this.set({ running: false, approval: undefined, question: undefined });
    }
  }

  apply(event: AgentEvent): void {
    switch (event.type) {
      case 'step_start':
        this.closeStreams();
        this.set({ step: event.step });
        break;
      case 'text':
        this.appendStream('assistant', event.delta);
        break;
      case 'reasoning':
        this.appendStream('reasoning', event.delta);
        break;
      case 'tool_call':
        this.closeStreams();
        this.push({ kind: 'tool', call: event.call, output: '', status: 'pending' });
        break;
      case 'tool_output':
        this.updateTool(event.callId, (e) => ({
          ...e,
          status: 'running',
          output: e.output + event.chunk,
        }));
        break;
      case 'tool_result':
        this.closeStreams();
        if (!this.findTool(event.call.id)) {
          // Not announced while streaming (e.g. a skipped call): show it now.
          this.push({ kind: 'tool', call: event.call, output: '', status: 'pending' });
        }
        this.updateTool(event.call.id, (e) => ({
          ...e,
          status: event.status,
          result: event.result,
        }));
        break;
      case 'checkpoint':
        break; // shown via /undo; a line per turn would be noise
      case 'notice':
        this.notice(event.level, event.message);
        break;
      case 'usage':
        break;
      case 'context':
        this.set({ contextTokens: event.tokens, contextEstimated: event.estimated });
        break;
      case 'compacted':
        this.set({ contextTokens: event.afterTokens, contextEstimated: true });
        this.notice(
          'info',
          `Summarised older history: ${formatTokens(event.beforeTokens)} → ${formatTokens(event.afterTokens)} tokens. Recent messages are kept word for word.`,
        );
        break;
      case 'turn_end': {
        this.closeStreams();
        const message = turnEndText(event.reason, event.message);
        if (message) this.notice(event.reason === 'aborted' ? 'info' : 'warn', message);
        this.planReady = event.reason === 'done' && this.session.agent.mode === 'plan';
        if (this.planReady) {
          this.notice('info', 'Plan ready. /act carries it out; or reply to refine the plan.');
        }
        break;
      }
    }
  }

  // --- entry bookkeeping ---

  private push(entry: NewEntry): void {
    const full: Entry = { ...entry, id: this.nextId++ };
    this.set({ live: [...this.state.live, full] });
    this.flush();
  }

  private notice(level: 'info' | 'warn' | 'error', text: string): void {
    this.push({ kind: 'notice', level, text });
  }

  private appendStream(kind: 'assistant' | 'reasoning', delta: string): void {
    const live = this.state.live;
    const last = live.at(-1);
    if (last && last.kind === kind && !last.final) {
      this.set({ live: [...live.slice(0, -1), { ...last, text: last.text + delta }] });
      return;
    }
    if (kind === 'assistant') this.closeStreams();
    if (kind === 'assistant' && delta.trim() === '') return; // no empty bubbles
    this.push({
      kind,
      text: kind === 'assistant' ? delta.replace(/^\s+/, '') : delta,
      final: false,
    });
  }

  /** Mark open text and reasoning blocks as complete. */
  private closeStreams(): void {
    let changed = false;
    const live = this.state.live.map((e) => {
      if ((e.kind === 'assistant' || e.kind === 'reasoning') && !e.final) {
        changed = true;
        return { ...e, text: e.text.trimEnd(), final: true };
      }
      return e;
    });
    if (!changed) return;
    this.set({
      live: live.filter(
        (e) => !((e.kind === 'assistant' || e.kind === 'reasoning') && e.text === ''),
      ),
    });
    this.flush();
  }

  private findTool(callId: string): Entry | undefined {
    return this.state.live.find((e) => e.kind === 'tool' && e.call.id === callId);
  }

  private updateTool(
    callId: string,
    update: (entry: Extract<Entry, { kind: 'tool' }>) => Entry,
  ): void {
    this.set({
      live: this.state.live.map((e) => (e.kind === 'tool' && e.call.id === callId ? update(e) : e)),
    });
    this.flush();
  }

  /** Move leading entries that can no longer change to `done`. */
  private flush(): void {
    const live = this.state.live;
    let i = 0;
    while (i < live.length && isFinal(live[i]!)) i++;
    if (i === 0) return;
    this.set({ done: [...this.state.done, ...live.slice(0, i)], live: live.slice(i) });
  }

  private finalizeAll(): void {
    this.closeStreams();
    const live = this.state.live.map((e) =>
      e.kind === 'tool' && (e.status === 'pending' || e.status === 'running')
        ? { ...e, status: 'skipped' as const }
        : e,
    );
    this.set({ done: [...this.state.done, ...live], live: [] });
  }

  /** For tests and the plain printer: a short description of a tool entry. */
  static describe(entry: Extract<Entry, { kind: 'tool' }>): string {
    return describeCall(entry.call);
  }
}

/** Messages the agent loop itself added (nudges, corrections), not the user. */
function isAgentNudge(text: string): boolean {
  return /^(Your reply was|You described what you will do|Your answer says files|You wrote code in your reply|Your tool call could not be used|Note: you have used)/.test(
    text,
  );
}

function isFinal(entry: Entry): boolean {
  switch (entry.kind) {
    case 'assistant':
    case 'reasoning':
      return entry.final;
    case 'tool':
      return entry.status !== 'pending' && entry.status !== 'running';
    default:
      return true;
  }
}

function oneLineQuote(text: string): string {
  const line = text.trim().split('\n')[0] ?? '';
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}
