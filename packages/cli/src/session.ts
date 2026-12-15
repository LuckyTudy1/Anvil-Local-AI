import {
  Agent,
  AnvilError,
  CheckpointStore,
  checkpointDirFor,
  PermissionPolicy,
  Sandbox,
  type AgentOptions,
  type AnyTool,
  type Approver,
  type Config,
  type ReviewHook,
  REVIEW_TOOL,
} from '@anvil/core';
import {
  coderSystemPrompt,
  delegateTool,
  diffText,
  loadInstructions,
  loadSkills,
  orchestratorSystemPrompt,
  orchestratorTools,
  parseReview,
  renderPrompt,
  repoMapBudget,
  reviewerSystemPrompt,
  reviewerTools,
  reviewTask,
  runSubAgent,
  selectTools,
  skillsSection,
  skillTool,
  specialistSystemPrompt,
  type DelegateRunner,
  type Skill,
} from '@anvil/agents';
import { buildRepoMap, checkSyntax, indexTools, RepoIndex } from '@anvil/index';
import { formatToolCall } from '@anvil/providers';
import { builtinTools, McpManager, prepareContainer, truncateMiddle } from '@anvil/tools';
import { loadPlugins } from './plugins.js';
import type { ModelChoice } from './setup.js';

export interface SessionOptions {
  choice: ModelChoice;
  config: Config;
  cwd: string;
  /** Anvil's home directory (~/.anvil), for checkpoints. */
  home: string;
  approver: Approver;
  askUser?: (question: string) => Promise<string>;
  /** Progress lines for slow set-up steps, such as pulling the sandbox image. */
  progress?: (line: string) => void;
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
  /** Whether the agent leads specialists through the delegate tool (agent.multi_agent). */
  multiAgent: boolean;
  /** Skills listed in the system prompt (.anvil/skills, ~/.anvil/skills). */
  skills: Skill[];
  /** MCP servers from the config, and their tools. */
  mcp: McpManager;
  /** Plugins that loaded, as "name (path)". */
  plugins: string[];
  /** Problems found while loading skills, MCP servers and plugins, for the user. */
  warnings: string[];
  /** Stop MCP servers. Call once the session is over. */
  close(): Promise<void>;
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
  if (config.sandbox.mode === 'docker') {
    // The user asked for commands to be contained; never fall back to running them here.
    const check = await prepareContainer(config.sandbox, options.progress);
    if (!check.ok) {
      throw new AnvilError(check.message, {
        hint: 'Commands are set to run in a container (sandbox.mode = "docker"), so the session did not start.',
      });
    }
  }
  const policy = new PermissionPolicy(config.permissions);
  const checkpoints = config.checkpoints.enabled
    ? new CheckpointStore(sandbox.root, checkpointDirFor(options.home, sandbox.root))
    : undefined;
  const index = new RepoIndex(sandbox.root);
  let instructions = await loadInstructions(sandbox.root, options.home);
  let repoMap = await mapFor(index, choice, config);
  const { skills, warnings } = await loadSkills(sandbox.root, options.home);
  const skillList = skillsSection(skills);
  const mcp = await McpManager.start(config.mcp.servers, { cwd: sandbox.root });
  for (const server of mcp.status) {
    if (!server.ok)
      warnings.push(`MCP server ${server.name} failed to start: ${server.error ?? ''}`);
  }
  const builtins = [...builtinTools(), ...indexTools(index)];
  const plugins = await loadPlugins(config.plugins, {
    home: options.home,
    root: sandbox.root,
    config,
    reserved: new Set([
      ...builtins.map((t) => t.name),
      ...mcp.tools.map((t) => t.name),
      'delegate',
      'skill',
      REVIEW_TOOL,
    ]),
  });
  warnings.push(...plugins.messages);

  const env = { cwd: sandbox.root };
  const context = () => ({
    instructions: instructions.text,
    ...(skillList ? { skills: skillList } : {}),
    ...(repoMap ? { repoMap: repoMap.text } : {}),
  });
  const tools = [
    ...selectTools(choice.profile.tier, [...builtins, ...plugins.tools]),
    // The user configured these servers, so their tools are offered to every tier.
    ...mcp.tools,
    ...(skills.length > 0 ? [skillTool(skills)] : []),
  ];
  const multiAgent =
    config.agent.multi_agent === 'on' ||
    (config.agent.multi_agent === 'auto' && choice.profile.tier === 'large');

  // Every agent of the session shares the model, sandbox, permissions and approvals.
  const makeAgent = (
    systemPrompt: string,
    agentTools: AnyTool[],
    extra: Partial<AgentOptions> = {},
  ): Agent =>
    new Agent({
      provider: choice.provider,
      model: choice.model,
      profile: choice.profile,
      tools: agentTools,
      systemPrompt,
      sandbox,
      config,
      policy,
      approver: options.approver,
      ...(options.askUser ? { askUser: options.askUser } : {}),
      compactPrompt: renderPrompt('compact'),
      checkSyntax,
      // Show argument examples in the syntax the model is asked to write.
      ...(choice.profile.toolMode === 'text' ? { formatExample: formatToolCall } : {}),
      ...extra,
    });
  // Sub-agents get their own step limit; their changes are covered by the
  // lead's checkpoint, taken before the delegate call runs.
  const subConfig: Config = {
    ...config,
    agent: { ...config.agent, max_steps: config.agent.sub_agent_max_steps },
  };

  const delegate: DelegateRunner = (specialist, task, runOptions) =>
    runSubAgent(
      makeAgent(specialistSystemPrompt(specialist, env, context()), tools, { config: subConfig }),
      task,
      runOptions,
    );

  const review: ReviewHook = async (request, { signal, onOutput }) => {
    let diff = '';
    if (checkpoints && request.checkpoint) {
      try {
        diff = await checkpoints.diffSince(request.checkpoint.id);
      } catch {
        // Fall back to the per-edit diffs below.
      }
    }
    if (diff.trim() === '') diff = diffText(request.diffs);
    // Leave most of the reviewer's context for reading files.
    const budgetChars = Math.floor(choice.profile.contextWindow * 3.5 * 0.35);
    const reviewer = makeAgent(reviewerSystemPrompt(env, instructions.text), reviewerTools(tools), {
      config: subConfig,
    });
    const result = await runSubAgent(
      reviewer,
      reviewTask(request.request, truncateMiddle(diff, budgetChars)),
      { signal, ...(onOutput ? { onOutput } : {}) },
    );
    return parseReview(result.answer, result.ended);
  };

  const systemPrompt = () =>
    multiAgent ? orchestratorSystemPrompt(env, context()) : coderSystemPrompt(env, context());
  const agent = makeAgent(
    systemPrompt(),
    multiAgent ? [...orchestratorTools(tools), delegateTool(delegate)] : tools,
    {
      ...(checkpoints ? { checkpoints } : {}),
      ...(config.agent.reviewer !== 'never' ? { review } : {}),
    },
  );
  const session: AgentSession = {
    agent,
    policy,
    sandbox,
    choice,
    index,
    multiAgent,
    skills,
    mcp,
    plugins: plugins.loaded,
    warnings,
    close: () => mcp.close(),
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
