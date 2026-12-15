import { relative } from 'node:path';
import { createElement } from 'react';
import { render } from 'ink';
import { BRAND, type LoadedConfig, type SavedSession, type SessionStore } from '@anvil/core';
import { createAgentSession } from '../session.js';
import { SessionRecorder } from '../history.js';
import type { Tracer } from '../trace.js';
import type { ModelChoice } from '../setup.js';
import { App } from '../ui/app.js';
import { UiController } from '../ui/controller.js';
import { formatTokens } from '../ui/format.js';
import { VERSION } from '../version.js';

/** The interactive agent session in the terminal (Ink). */
export async function runTui(
  choice: ModelChoice,
  loaded: LoadedConfig,
  cwd: string,
  options: { tracer?: Tracer; resumed?: SavedSession; store?: SessionStore; plan?: boolean } = {},
): Promise<void> {
  // The agent needs the controller's approver and the controller needs the
  // agent; late-bound callbacks break the cycle.
  const ref: { controller?: UiController } = {};
  const session = await createAgentSession({
    choice,
    config: loaded.config,
    cwd,
    home: loaded.home,
    approver: (request) => ref.controller!.approver(request),
    askUser: (question) => ref.controller!.askUser(question),
    progress: (line) => process.stderr.write(`${line}\n`),
  });
  if (options.resumed) SessionRecorder.resume(session.agent, options.resumed);
  if (options.plan) session.agent.mode = 'plan';
  const recorder =
    options.store && loaded.config.sessions.save
      ? new SessionRecorder(options.store, session.sandbox.root, choice.model, options.resumed)
      : undefined;
  const controller = new UiController(session, {
    ...(options.tracer ? { tracer: options.tracer } : {}),
    ...(recorder ? { onTurnEnd: () => recorder.save(session.agent) } : {}),
  });
  ref.controller = controller;

  const p = choice.profile;
  controller.showLines([
    `${BRAND.name} ${VERSION}`,
    `${choice.model} via ${choice.providerId} · context ${formatTokens(p.contextWindow)} · ${p.toolMode} tool calls · ${session.sandbox.root}`,
    ...(session.instructionSources.length > 0
      ? [`Instructions: ${session.instructionSources.map((p) => relative(cwd, p) || p).join(', ')}`]
      : [
          `No ${BRAND.instructionsFile} yet: /init writes one so future sessions start with context.`,
        ]),
    ...(session.skills.length > 0
      ? [`Skills: ${session.skills.map((skill) => skill.name).join(', ')}`]
      : []),
    ...(session.multiAgent ? ['Multi-agent: the agent delegates to specialists.'] : []),
    // Servers that failed are listed with the warnings below.
    ...session.mcp
      .describe()
      .filter((_, i) => session.mcp.status[i]?.ok)
      .map((line) => `MCP ${line}`),
    ...(session.plugins.length > 0 ? [`Plugins: ${session.plugins.join(', ')}`] : []),
    ...(loaded.config.sandbox.mode === 'docker'
      ? [
          `Commands run in a ${loaded.config.sandbox.image} container${loaded.config.sandbox.network ? '' : ' with no network'}.`,
        ]
      : []),
    ...session.warnings,
    session.checkpoints
      ? 'Changes are checkpointed: /undo reverts the last turn.'
      : 'Checkpoints are off: /undo is unavailable.',
    options.resumed
      ? `Resumed "${options.resumed.title}" (${options.resumed.messageCount} messages, session ${options.resumed.id}).`
      : 'Type a task, or /help.',
  ]);
  if (options.resumed) controller.replay(options.resumed.messages);

  const instance = render(
    createElement(App, { controller, showReasoning: loaded.config.ui.show_reasoning }),
    {
      exitOnCtrlC: false,
    },
  );
  await instance.waitUntilExit();
  controller.interrupt();
  await controller.idle();
  await session.close();
}
