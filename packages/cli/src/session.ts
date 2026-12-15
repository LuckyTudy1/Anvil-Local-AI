import {
  Agent,
  CheckpointStore,
  checkpointDirFor,
  PermissionPolicy,
  Sandbox,
  type Approver,
  type Config,
} from '@anvil/core';
import { coderSystemPrompt, selectTools } from '@anvil/agents';
import { formatToolCall } from '@anvil/providers';
import type { ModelChoice } from './setup.js';

export interface SessionOptions {
  choice: ModelChoice;
  config: Config;
  cwd: string;
  /** Anvil's home directory (~/.anvil), for checkpoints. */
  home: string;
  approver: Approver;
  askUser?: (question: string) => Promise<string>;
}

export interface AgentSession {
  agent: Agent;
  policy: PermissionPolicy;
  sandbox: Sandbox;
  checkpoints?: CheckpointStore;
  choice: ModelChoice;
}

/** Build a coding agent for a project: tools, sandbox, permissions, checkpoints and prompt. */
export async function createAgentSession(options: SessionOptions): Promise<AgentSession> {
  const { choice, config } = options;
  const sandbox = await Sandbox.create(options.cwd);
  const policy = new PermissionPolicy(config.permissions);
  const checkpoints = config.checkpoints.enabled
    ? new CheckpointStore(sandbox.root, checkpointDirFor(options.home, sandbox.root))
    : undefined;
  const agent = new Agent({
    provider: choice.provider,
    model: choice.model,
    profile: choice.profile,
    tools: selectTools(choice.profile.tier),
    systemPrompt: coderSystemPrompt({ cwd: sandbox.root }),
    sandbox,
    config,
    policy,
    approver: options.approver,
    ...(options.askUser ? { askUser: options.askUser } : {}),
    ...(checkpoints ? { checkpoints } : {}),
    // Show argument examples in the syntax the model is asked to write.
    ...(choice.profile.toolMode === 'text' ? { formatExample: formatToolCall } : {}),
  });
  return { agent, policy, sandbox, choice, ...(checkpoints ? { checkpoints } : {}) };
}
