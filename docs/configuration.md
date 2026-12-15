# Configuration reference

Anvil reads TOML configuration from two places and merges them:

| File                           | Scope                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `~/.anvil/config.toml`         | Global: your machine, your providers, your defaults. Set `ANVIL_HOME` to move `~/.anvil`. |
| `<project>/.anvil/config.toml` | Per project. It can only **tighten** settings until the project is trusted (see below).   |

Precedence, lowest first: built-in defaults → global file → project file →
the environment (`ANVIL_PROVIDER`, `ANVIL_MODEL`) → command-line flags
(`--provider`, `--model`).

Every key is optional. Unknown keys are errors rather than being silently
ignored, so a typo such as `max_step` is reported with the file and key path.

## `[model]`

```toml
[model]
provider = "ollama"            # a key under [providers]; unset = auto-detect
name = "qwen2.5-coder:14b"     # as the provider names it; unset = auto-detect / ask
```

## `[providers.<id>]`

These are built in and can be overridden:

```toml
[providers.ollama]
type = "ollama"
base_url = "http://127.0.0.1:11434"

[providers.lmstudio]
type = "openai-compatible"
base_url = "http://127.0.0.1:1234/v1"

[providers.llamacpp]
type = "openai-compatible"
base_url = "http://127.0.0.1:8080/v1"
```

To add a vLLM server or any other OpenAI-compatible server:

```toml
[providers.vllm]
type = "openai-compatible"
base_url = "http://gpu-box.local:8000/v1"
api_key_env = "VLLM_API_KEY"   # name of an env var; never put the key itself here
headers = { "X-Team" = "tools" }
```

Only providers whose `base_url` points at this machine are probed during
auto-detection.

## `[profiles."<model or glob>"]`

These override how a model is driven. The key is an exact model name or a glob
(`"qwen2.5-coder:*"`). When several entries match, the more specific one wins.

| Key                 | Values                                        | Meaning                                                                                          |
| ------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `context_window`    | integer ≥ 1024                                | Context requested from the server (Ollama `num_ctx`). Larger contexts cost RAM for the KV cache. |
| `max_output_tokens` | integer                                       | Cap on tokens per reply.                                                                         |
| `temperature`       | 0–2                                           | Sampling temperature.                                                                            |
| `tool_mode`         | `"text"`, `"native"`                          | Use Anvil's text tool protocol or the server's native tool calling.                              |
| `edit_format`       | `"search_replace"`, `"whole_file"`, `"udiff"` | Preferred edit tool.                                                                             |
| `tier`              | `"small"`, `"medium"`, `"large"`              | Controls how many tools are offered and how verbose the prompts are.                             |
| `reasoning`         | `"none"`, `"think-tags"`, `"native"`          | How the model exposes its reasoning.                                                             |

Run `anvil doctor` to see the profile that applies to your configured model.

## `[agent]`

| Key                   | Default  | Meaning                                                                                                                         |
| --------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `max_steps`           | 40       | Model calls per task before Anvil stops and asks.                                                                               |
| `reviewer`            | `"auto"` | Review a finished change with a read-only reviewer agent: `auto` (more than one file or 40 lines), `always`, `never`.           |
| `multi_agent`         | `"auto"` | Offer the `delegate` tool, which hands sub-tasks to web, backend and game specialists: `auto` (large models only), `on`, `off`. |
| `sub_agent_max_steps` | 25       | Step limit for one delegated sub-task or review.                                                                                |

## `[verify]`

After a turn that changed files, Anvil runs the tests if the model did not,
and sends failures back to it.

| Key            | Default  | Meaning                                                                                                                         |
| -------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`      | `true`   | Run the tests automatically.                                                                                                    |
| `test_command` | detected | The command, e.g. `"npm test && npm run lint"`. Detected from `package.json`, Cargo, Go, Deno, pytest or a Makefile when unset. |
| `max_rounds`   | 2        | How many times one turn may go back to fix failing tests.                                                                       |
| `timeout`      | 600      | Seconds before a test run is stopped.                                                                                           |

## `[repo_map]`

| Key          | Default | Meaning                                                                                    |
| ------------ | ------- | ------------------------------------------------------------------------------------------ |
| `enabled`    | `true`  | Put a ranked map of the project's code in the system prompt.                               |
| `max_tokens` | by tier | Budget for the map: 1024 (small), 2048 (medium), 4096 (large), at most 10% of the context. |

## `[sessions]`

| Key    | Default | Meaning                                                                       |
| ------ | ------- | ----------------------------------------------------------------------------- |
| `save` | `true`  | Save conversations to `~/.anvil/sessions.db` for `--continue` and `--resume`. |

## `[permissions]`

```toml
[permissions.tools]
run_command = "ask"     # allow | ask | deny, per tool
write_file = "allow"

[permissions.shell]
allow = ["npm run build", "pnpm lint"]   # command prefixes that never need approval
deny = ["git push", "npm publish"]       # command prefixes that are always refused
```

Some shell commands are always refused, whatever the config says: `rm -rf /`,
`mkfs`, fork bombs, `curl … | sh` and similar.

## `[tools]`

| Key               | Default | Meaning                                  |
| ----------------- | ------- | ---------------------------------------- |
| `web_fetch`       | `false` | Allow the agent to fetch web pages.      |
| `command_timeout` | 120     | Seconds before `run_command` is stopped. |

## `[mcp.servers.<name>]`

Tools from [MCP](extending.md#mcp) servers. The name (letters, digits, `-`,
`_`, at most 32) prefixes the server's tools: `github_create_issue`.

| Key       | Default | Meaning                                                                 |
| --------- | ------- | ----------------------------------------------------------------------- |
| `command` |         | Program to start for a local server, spoken to over stdin/stdout.       |
| `args`    | `[]`    | Its arguments.                                                          |
| `env`     |         | Extra environment variables for it. `${NAME}` is expanded from yours.   |
| `url`     |         | A remote server's Streamable HTTP endpoint, instead of `command`.       |
| `headers` |         | HTTP headers for `url`, such as `Authorization`. `${NAME}` is expanded. |
| `enabled` | `true`  | `false` keeps the entry but does not start the server.                  |
| `timeout` | 60      | Seconds a single tool call may take.                                    |

Set exactly one of `command` and `url`.

## `plugins`

A top-level list of [plugin](extending.md#plugins) modules: file paths
(absolute, `~/…`, or relative to `~/.anvil`) or package names.

```toml
plugins = ["~/anvil-plugins/word-count.mjs"]
```

## `[checkpoints]`, `[ui]`

```toml
[checkpoints]
enabled = true          # shadow-git snapshots before each writing turn; powers /undo

[ui]
show_reasoning = true   # show <think> output, dimmed
```

## Project trust

A repository can contain `.anvil/config.toml`. Until you run `anvil trust` in
that project, Anvil **ignores** the parts of that file that would loosen
security, and prints a warning:

- any `[providers.*]` entry. A project could otherwise send your code to a
  server it chose;
- any `permissions.tools` entry set to `allow`;
- `permissions.shell.allow`;
- `tools.web_fetch = true`;
- `[mcp]` and `plugins`, which would start programs or load code.

Everything else, including stricter permissions, applies immediately.
`anvil trust` records the project's real path in `~/.anvil/trusted.json`.
