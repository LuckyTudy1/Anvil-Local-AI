import { platform } from 'node:os';
import { errorMessage, type Message, type Usage } from '@anvil/core';
import { renderPrompt } from '@anvil/agents';
import type { LineReader } from '../lines.js';
import type { ModelChoice } from '../setup.js';
import { fmt, out } from '../term.js';

/**
 * Plain streaming chat (M0). This is the transport check: the model streams,
 * reasoning is shown dimmed, Ctrl+C interrupts a reply, and per-reply stats
 * show what the hardware is doing. The agent TUI replaces this as the default
 * interactive mode in M1.
 */
export async function runChat(
  choice: ModelChoice,
  input: LineReader,
  options: { cwd: string; showReasoning: boolean },
): Promise<void> {
  const messages: Message[] = [
    { role: 'system', content: renderPrompt('chat', { os: platform(), cwd: options.cwd }) },
  ];
  let controller: AbortController | undefined;
  input.rl.on('SIGINT', () => {
    if (controller) controller.abort();
    else input.close();
  });

  out(
    fmt.dim(
      `${choice.model} via ${choice.providerId} · context ${choice.profile.contextWindow} · Ctrl+C to interrupt, Ctrl+D to quit`,
    ),
  );
  for (;;) {
    const line = await input.next(fmt.bold('› '));
    if (line === undefined) return; // Ctrl+D, Ctrl+C at the prompt, or end of piped input
    if (line.trim() === '') continue;
    if (line.trim() === '/exit' || line.trim() === '/quit') return;
    messages.push({ role: 'user', content: line });

    controller = new AbortController();
    const started = performance.now();
    let reply = '';
    let usage: Usage | undefined;
    let inReasoning = false;
    try {
      for await (const event of choice.provider.chat(
        { model: choice.model, messages, profile: choice.profile },
        controller.signal,
      )) {
        if (event.type === 'reasoning' && options.showReasoning) {
          if (!inReasoning) process.stdout.write(fmt.dim('thinking: '));
          inReasoning = true;
          process.stdout.write(fmt.dim(event.delta));
        } else if (event.type === 'text') {
          if (inReasoning) process.stdout.write('\n');
          inReasoning = false;
          reply += event.delta;
          process.stdout.write(event.delta);
        } else if (event.type === 'usage') {
          usage = event.usage;
        } else if (event.type === 'done' && event.stopReason === 'aborted') {
          process.stdout.write(fmt.yellow(' [interrupted]'));
        }
      }
    } catch (error) {
      out();
      out(fmt.red(errorMessage(error)));
      messages.pop();
      controller = undefined;
      continue;
    }
    controller = undefined;
    messages.push({ role: 'assistant', content: reply });
    out();
    const seconds = (performance.now() - started) / 1000;
    const stats = [`${seconds.toFixed(1)}s`];
    if (usage) {
      stats.push(`${usage.inputTokens} in / ${usage.outputTokens} out`);
      const genSeconds = usage.generationMs !== undefined ? usage.generationMs / 1000 : seconds;
      if (usage.outputTokens > 0 && genSeconds > 0)
        stats.push(`${(usage.outputTokens / genSeconds).toFixed(1)} tok/s`);
    }
    out(fmt.dim(stats.join(' · ')));
  }
}
