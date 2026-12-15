import { relative } from 'node:path';
import { createElement } from 'react';
import { render } from 'ink';
import { BRAND, type LoadedConfig } from '@anvil/core';
import { createAgentSession } from '../session.js';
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
  tracer?: Tracer,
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
  });
  const controller = new UiController(session, tracer);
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
    session.checkpoints
      ? 'Changes are checkpointed: /undo reverts the last turn.'
      : 'Checkpoints are off: /undo is unavailable.',
    'Type a task, or /help.',
  ]);

  const instance = render(
    createElement(App, { controller, showReasoning: loaded.config.ui.show_reasoning }),
    {
      exitOnCtrlC: false,
    },
  );
  await instance.waitUntilExit();
  controller.interrupt();
  await controller.idle();
}
