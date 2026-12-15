import {
  Agent,
  CheckpointStore,
  checkpointDirFor,
  PermissionPolicy,
  Sandbox,
  type Approver,
  type Config,
} from '@anvil/core';
import {
  coderSystemPrompt,
  loadInstructions,
  renderPrompt,
  repoMapBudget,
  selectTools,
} from '@anvil/agents';
import { buildRepoMap, checkSyntax, indexTools, RepoIndex } from '@anvil/index';
import { formatToolCall } from '@anvil/providers';
import { builtinTools } from '@anvil/tools';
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

export interface RepoMapInfo {
  text: string;
  /** Source files indexed. */
  files: number;
  budgetTokens: number;
  millis: number;
}

export interface AgentSession {
  agent: Agent;
  policy: PermissionPolicy;
  sandbox: Sandbox;
  checkpoints?: CheckpointStore;
  choice: ModelChoice;
  index: RepoIndex;
  /** Instruction files (ANVIL.md, AGENTS.md, ~/.anvil/ANVIL.md) in the system prompt. */
  instructionSources: string[];
  /** The repo map in the system prompt, if any. */
  repoMap?: RepoMapInfo;
  /** Re-read the instruction files into the system prompt (after /init). */
  reloadInstructions(): Promise<string[]>;
  /** Re-index the project and rebuild the repo map in the system prompt. */
  rebuildRepoMap(): Promise<RepoMapInfo | undefined>;
}

/** Indexing a huge repo must not hold up the first prompt for long. */
const MAP_TIMEOUT_MS = 20_000;

/** Build a coding agent for a project: tools, sandbox, permissions, checkpoints and prompt. */
export async function createAgentSession(options: SessionOptions): Promise<AgentSession> {
  const { choice, config } = options;
  const sandbox = await Sandbox.create(options.cwd);
  const policy = new PermissionPolicy(config.permissions);
  const checkpoints = config.checkpoints.enabled
    ? new CheckpointStore(sandbox.root, checkpointDirFor(options.home, sandbox.root))
    : undefined;
  const index = new RepoIndex(sandbox.root);
  let instructions = await loadInstructions(sandbox.root, options.home);
  let repoMap = await mapFor(index, choice, config);

  const systemPrompt = () =>
    coderSystemPrompt(
      { cwd: sandbox.root },
      { instructions: instructions.text, ...(repoMap ? { repoMap: repoMap.text } : {}) },
    );
  const agent = new Agent({
    provider: choice.provider,
    model: choice.model,
    profile: choice.profile,
    tools: selectTools(choice.profile.tier, [...builtinTools(), ...indexTools(index)]),
    systemPrompt: systemPrompt(),
    sandbox,
    config,
    policy,
    approver: options.approver,
    ...(options.askUser ? { askUser: options.askUser } : {}),
    ...(checkpoints ? { checkpoints } : {}),
    compactPrompt: renderPrompt('compact'),
    checkSyntax,
    // Show argument examples in the syntax the model is asked to write.
    ...(choice.profile.toolMode === 'text' ? { formatExample: formatToolCall } : {}),
  });
  const session: AgentSession = {
    agent,
    policy,
    sandbox,
    choice,
    index,
    instructionSources: instructions.sources,
    ...(repoMap ? { repoMap } : {}),
    async reloadInstructions() {
      instructions = await loadInstructions(sandbox.root, options.home);
      agent.setSystemPrompt(systemPrompt());
      session.instructionSources = instructions.sources;
      return instructions.sources;
    },
    async rebuildRepoMap() {
      repoMap = await mapFor(index, choice, config);
      agent.setSystemPrompt(systemPrompt());
      if (repoMap) session.repoMap = repoMap;
      else delete session.repoMap;
      return repoMap;
    },
    ...(checkpoints ? { checkpoints } : {}),
  };
  return session;
}

async function mapFor(
  index: RepoIndex,
  choice: ModelChoice,
  config: Config,
): Promise<RepoMapInfo | undefined> {
  if (!config.repo_map.enabled) return undefined;
  const budgetTokens = repoMapBudget(
    choice.profile.tier,
    choice.profile.contextWindow,
    config.repo_map.max_tokens,
  );
  if (budgetTokens < 200) return undefined;
  const started = Date.now();
  try {
    await index.refresh({ signal: AbortSignal.timeout(MAP_TIMEOUT_MS) });
  } catch {
    // Too slow or unreadable: work without a map. find_symbol still indexes on demand.
    return undefined;
  }
  const text = buildRepoMap(index, { maxTokens: budgetTokens });
  if (!text) return undefined;
  return { text, files: index.size, budgetTokens, millis: Date.now() - started };
}
