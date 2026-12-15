import type { AgentEvent, ApprovalAnswer, ApprovalRequest, TurnEndReason } from '@anvil/core';
import type { AgentSession } from '../session.js';
import type { Tracer } from '../trace.js';
import { fmt } from '../term.js';
import {
  clipLines,
  describeCall,
  describeResult,
  diffHeader,
  diffLines,
  turnEndText,
} from '../ui/format.js';

/**
 * Non-interactive agent run: `anvil -p "task"` or a task piped on stdin.
 * The model's answer goes to stdout; tool activity, diffs and notices go to
 * stderr, so `anvil -p ... > answer.md` captures just the answer.
 *
 * Nobody is there to approve actions, so anything that would ask is declined
 * (and the model is told why) unless --yes was given.
 */

export interface PlainOptions {
  autoApprove: boolean;
  showReasoning: boolean;
  stdout?: NodeJS.WritableStream;
  stderr?: NodeJS.WritableStream;
  tracer?: Tracer;
}

export const NO_APPROVAL_FEEDBACK =
  'This is a non-interactive run, so nobody can approve this action. Do not retry it. Finish what you can without it and explain what remains to be done.';

export function plainApprover(autoApprove: boolean, log: (line: string) => void) {
  return (request: ApprovalRequest): Promise<ApprovalAnswer> => {
    if (autoApprove) return Promise.resolve({ kind: 'yes' });
    log(
      fmt.errYellow(
        `declined (needs approval; rerun with --yes to allow): ${request.preview.title}`,
      ),
    );
    return Promise.resolve({ kind: 'no', feedback: NO_APPROVAL_FEEDBACK });
  };
}

export const NO_USER_ANSWER =
  'No user is available to answer in this non-interactive run. Make a reasonable assumption, continue, and state the assumption in your final answer.';

export function exitCodeFor(reason: TurnEndReason): number {
  if (reason === 'done') return 0;
  if (reason === 'aborted') return 130;
  return 1;
}

export async function runAgentPlain(
  session: AgentSession,
  prompt: string,
  options: PlainOptions,
): Promise<number> {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const log = (line: string) => stderr.write(`${line}\n`);

  const controller = new AbortController();
  const onSigint = () => controller.abort();
  process.on('SIGINT', onSigint);

  let atLineStart = true;
  let inReasoning = false;
  let reason: TurnEndReason = 'error';
  const write = (text: string) => {
    if (text === '') return;
    stdout.write(text);
    atLineStart = text.endsWith('\n');
  };
  const endLine = () => {
    if (!atLineStart) write('\n');
  };

  try {
    for await (const event of session.agent.run(prompt, controller.signal)) {
      options.tracer?.event(event);
      if (event.type !== 'reasoning' && inReasoning) {
        stderr.write('\n');
        inReasoning = false;
      }
      reason =
        printEvent(event, { write, endLine, log, stderr, showReasoning: options.showReasoning }) ??
        reason;
      if (event.type === 'reasoning' && options.showReasoning) inReasoning = true;
    }
  } finally {
    process.off('SIGINT', onSigint);
    options.tracer?.turnEnd(session.agent.messages);
  }
  endLine();
  return exitCodeFor(reason);
}

interface PrintContext {
  write: (text: string) => void;
  endLine: () => void;
  log: (line: string) => void;
  stderr: NodeJS.WritableStream;
  showReasoning: boolean;
}

function printEvent(event: AgentEvent, ctx: PrintContext): TurnEndReason | undefined {
  switch (event.type) {
    case 'text':
      ctx.write(event.delta);
      return undefined;
    case 'reasoning':
      if (ctx.showReasoning) ctx.stderr.write(fmt.errDim(event.delta));
      return undefined;
    case 'tool_call':
      ctx.endLine();
      return undefined;
    case 'tool_result': {
      const ok = event.status === 'ok';
      const icon = ok ? fmt.errGreen('●') : fmt.errRed(event.status === 'error' ? '✗' : '⊘');
      ctx.log(
        `${icon} ${describeCall(event.call)} ${fmt.errDim(`— ${describeResult(event.result, event.status)}`)}`,
      );
      for (const diff of event.result.diffs ?? []) {
        ctx.log(fmt.errBold(`  ${diffHeader(diff)}`));
        const { head, omitted } = clipLines(diffLines(diff), 40);
        for (const line of head) {
          const text = `  ${line.text}`;
          ctx.log(
            line.kind === 'add'
              ? fmt.errGreen(text)
              : line.kind === 'del'
                ? fmt.errRed(text)
                : fmt.errDim(text),
          );
        }
        if (omitted > 0) ctx.log(fmt.errDim(`  … ${omitted} more lines`));
      }
      return undefined;
    }
    case 'compacted':
      ctx.endLine();
      ctx.log(
        fmt.errDim(
          `summarised older history: ~${event.beforeTokens} → ~${event.afterTokens} tokens`,
        ),
      );
      return undefined;
    case 'notice':
      ctx.endLine();
      ctx.log(event.level === 'warn' ? fmt.errYellow(event.message) : fmt.errDim(event.message));
      return undefined;
    case 'turn_end': {
      ctx.endLine();
      const message = turnEndText(event.reason, event.message);
      if (message) ctx.log(fmt.errYellow(message));
      return event.reason;
    }
    default:
      return undefined;
  }
}
