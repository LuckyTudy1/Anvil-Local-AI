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

const ProviderType = z.enum(['ollama', 'openai-compatible']);

export const ProviderConfig = z.strictObject({
  type: ProviderType,
  base_url: z.url({ error: 'must be a URL such as http://127.0.0.1:11434' }),
  /** Name of an environment variable holding the API key. Never the key itself. */
  api_key_env: z.string().min(1).optional(),
  /** Extra HTTP headers sent with every request. */
  headers: z.record(z.string(), z.string()).optional(),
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
});
export type ProfileOverride = z.infer<typeof ProfileOverride>;

export const DEFAULT_PROVIDERS: Record<string, ProviderConfig> = {
  ollama: { type: 'ollama', base_url: 'http://127.0.0.1:11434' },
  lmstudio: { type: 'openai-compatible', base_url: 'http://127.0.0.1:1234/v1' },
  llamacpp: { type: 'openai-compatible', base_url: 'http://127.0.0.1:8080/v1' },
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
