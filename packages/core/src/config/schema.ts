import { z } from 'zod';

/**
 * Configuration schema for ~/.anvil/config.toml and <project>/.anvil/config.toml.
 *
 * Keys are snake_case because that is what users write in TOML; the parsed
 * object keeps the same keys so error messages and docs match the file.
 * Every field has a default, so an empty file is a valid config. Objects are
 * strict: an unknown key is almost always a typo, and silently ignoring
 * `max_step = 10` is worse than an error.
 */

export const PermissionLevel = z.enum(['allow', 'ask', 'deny']);
export type PermissionLevel = z.infer<typeof PermissionLevel>;

const ProviderType = z.enum(['ollama', 'openai-compatible', 'anthropic']);

export const ProviderConfig = z.strictObject({
  type: ProviderType,
  base_url: z.url({ error: 'must be a URL such as http://127.0.0.1:11434' }),
  /** Name of an environment variable holding the API key. Never the key itself. */
  api_key_env: z.string().min(1).optional(),
  /** Extra HTTP headers sent with every request. */
  headers: z.record(z.string(), z.string()).optional(),
  /** Model to use when this provider is chosen without one. */
  default_model: z.string().min(1).optional(),
});
export type ProviderConfig = z.infer<typeof ProviderConfig>;

export const ProfileOverride = z.strictObject({
  context_window: z.int().min(1024).optional(),
  max_output_tokens: z.int().min(64).optional(),
  temperature: z.number().min(0).max(2).optional(),
  tool_mode: z.enum(['native', 'text']).optional(),
  edit_format: z.enum(['search_replace', 'whole_file', 'udiff']).optional(),
  tier: z.enum(['small', 'medium', 'large']).optional(),
  reasoning: z.enum(['none', 'think-tags', 'native']).optional(),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
});
export type ProfileOverride = z.infer<typeof ProfileOverride>;

/** An MCP server: a local command speaking stdio, or a remote URL (Streamable HTTP). */
export const McpServer = z
  .strictObject({
    command: z.string().min(1).optional(),
    args: z.array(z.string()).default([]),
    /** Extra environment for the command; ${NAME} is expanded from Anvil's environment. */
    env: z.record(z.string(), z.string()).optional(),
    url: z.url().optional(),
    /** HTTP headers for a remote server; ${NAME} is expanded, so tokens stay out of the file. */
    headers: z.record(z.string(), z.string()).optional(),
    enabled: z.boolean().default(true),
    /** Seconds to wait for one call. */
    timeout: z.int().min(1).max(3600).default(60),
  })
  .refine((server) => (server.command === undefined) !== (server.url === undefined), {
    error: 'set either command (a local server) or url (a remote one)',
  });
export type McpServerConfig = z.infer<typeof McpServer>;

export const DEFAULT_PROVIDERS: Record<string, ProviderConfig> = {
  ollama: { type: 'ollama', base_url: 'http://127.0.0.1:11434' },
  lmstudio: { type: 'openai-compatible', base_url: 'http://127.0.0.1:1234/v1' },
  llamacpp: { type: 'openai-compatible', base_url: 'http://127.0.0.1:8080/v1' },
  // Hosted APIs. Never used unless chosen with --provider or [model]; never probed.
  anthropic: {
    type: 'anthropic',
    base_url: 'https://api.anthropic.com',
    default_model: 'claude-opus-5-5',
  },
  openai: {
    type: 'openai-compatible',
    base_url: 'https://api.openai.com/v1',
    api_key_env: 'OPENAI_API_KEY',
  },
  openrouter: {
    type: 'openai-compatible',
    base_url: 'https://openrouter.ai/api/v1',
    api_key_env: 'OPENROUTER_API_KEY',
  },
  groq: {
    type: 'openai-compatible',
    base_url: 'https://api.groq.com/openai/v1',
    api_key_env: 'GROQ_API_KEY',
  },
  deepseek: {
    type: 'openai-compatible',
    base_url: 'https://api.deepseek.com/v1',
    api_key_env: 'DEEPSEEK_API_KEY',
    default_model: 'deepseek-chat',
  },
};

export const ConfigSchema = z.strictObject({
  model: z
    .strictObject({
      /** Key of an entry under [providers]. Unset means auto-detect. */
      provider: z.string().min(1).optional(),
      /** Model name as the provider knows it. Unset means auto-detect. */
      name: z.string().min(1).optional(),
    })
    .prefault({}),
  providers: z.record(z.string().min(1), ProviderConfig).prefault({}),
  /** Keyed by exact model name or a glob such as "qwen2.5-coder:*". */
  profiles: z.record(z.string().min(1), ProfileOverride).prefault({}),
  agent: z
    .strictObject({
      max_steps: z.int().min(1).max(500).default(40),
      /**
       * Review a finished change with a separate read-only agent. "auto"
       * reviews changes to more than one file or of more than 40 lines.
       */
      reviewer: z.enum(['auto', 'always', 'never']).default('auto'),
      /**
       * Let the agent hand sub-tasks to specialists (web, backend, game) with
       * the delegate tool. "auto" turns it on for large models only.
       */
      multi_agent: z.enum(['auto', 'on', 'off']).default('auto'),
      /** Step limit for one delegated sub-task or review. */
      sub_agent_max_steps: z.int().min(1).max(200).default(25),
    })
    .prefault({}),
  permissions: z
    .strictObject({
      /** Per-tool overrides, e.g. { run_command = "ask", write_file = "allow" }. */
      tools: z.record(z.string(), PermissionLevel).prefault({}),
      shell: z
        .strictObject({
          /** Command prefixes that never need approval, e.g. "npm run build". */
          allow: z.array(z.string().min(1)).default([]),
          /** Command prefixes that are always refused, e.g. "git push". */
          deny: z.array(z.string().min(1)).default([]),
        })
        .prefault({}),
    })
    .prefault({}),
  tools: z
    .strictObject({
      /** web_fetch sends requests to the internet, so it is opt-in. */
      web_fetch: z.boolean().default(false),
      /** Default timeout for run_command, in seconds. */
      command_timeout: z.int().min(1).max(3600).default(120),
    })
    .prefault({}),
  checkpoints: z
    .strictObject({
      enabled: z.boolean().default(true),
    })
    .prefault({}),
  sessions: z
    .strictObject({
      /** Save conversations to ~/.anvil/sessions.db for --continue and --resume. */
      save: z.boolean().default(true),
    })
    .prefault({}),
  verify: z
    .strictObject({
      /** After a turn that changed files, run the tests and send failures back to the model. */
      enabled: z.boolean().default(true),
      /** The test command; detected from package.json, Cargo.toml, go.mod, pytest config… when unset. */
      test_command: z.string().optional(),
      /** How many times a turn may go back to fix failing tests. */
      max_rounds: z.int().min(0).max(10).default(2),
      /** Timeout for one test run, in seconds. */
      timeout: z.int().min(1).max(7200).default(600),
    })
    .prefault({}),
  sandbox: z
    .strictObject({
      /**
       * Where run_command and run_tests run: "off" runs them directly on this
       * machine; "docker" runs each one in a throwaway container that sees only
       * the project folder.
       */
      mode: z.enum(['off', 'docker']).default('off'),
      /** Container image. It needs the project's toolchain (node, python, …). */
      image: z.string().min(1).default('node:22-bookworm'),
      /** Allow network access from the container. Off by default. */
      network: z.boolean().default(false),
      /** Container memory limit, as Docker takes it, e.g. "4g". */
      memory: z
        .string()
        .regex(/^\d+[bkmg]?$/i, 'use a size like 512m or 4g')
        .optional(),
      /** CPU limit, e.g. 2 or 1.5. */
      cpus: z.number().positive().optional(),
      /** Names of environment variables to pass into the container. None by default. */
      env: z.array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/)).default([]),
      /** The container CLI: "docker", or a compatible one such as "podman". */
      command: z.string().min(1).default('docker'),
    })
    .prefault({}),
  mcp: z
    .strictObject({
      servers: z
        .record(
          z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, 'use letters, digits, - and _'),
          McpServer,
        )
        .prefault({}),
    })
    .prefault({}),
  /** JavaScript modules that add tools (see docs/plugins.md). */
  plugins: z.array(z.string().min(1)).default([]),
  repo_map: z
    .strictObject({
      /** Put a ranked map of the project's code in the system prompt. */
      enabled: z.boolean().default(true),
      /** Token budget for the map. Default: by model tier, at most 10% of the context. */
      max_tokens: z.int().min(0).optional(),
    })
    .prefault({}),
  ui: z
    .strictObject({
      show_reasoning: z.boolean().default(true),
    })
    .prefault({}),
});

export type Config = z.infer<typeof ConfigSchema>;
