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

### Hosted providers

These are built in too, but Anvil never contacts them unless you choose one
with `--provider` (or `--model claude-…`) or in `[model]`. Your code is
then sent to that company's servers.

| Id           | Type                | API key from                             | Default model     |
| ------------ | ------------------- | ---------------------------------------- | ----------------- |
| `anthropic`  | `anthropic`         | `ANTHROPIC_API_KEY`, or `ant auth login` | `claude-opus-5-5` |
| `openai`     | `openai-compatible` | `OPENAI_API_KEY`                         | none: pass `-m`   |
| `openrouter` | `openai-compatible` | `OPENROUTER_API_KEY`                     | none: pass `-m`   |
| `groq`       | `openai-compatible` | `GROQ_API_KEY`                           | none: pass `-m`   |
| `deepseek`   | `openai-compatible` | `DEEPSEEK_API_KEY`                       | `deepseek-chat`   |

```bash
anvil --provider anthropic                     # claude-opus-5-5
anvil --model claude-sonnet-5-5                # implies --provider anthropic
anvil --provider openrouter --model qwen/qwen3-coder
```

`default_model` sets the model used when a provider is chosen without one.

The `anthropic` type uses Anthropic's Messages API through the official SDK.
It needs no `api_key_env`: the SDK reads `ANTHROPIC_API_KEY`,
`ANTHROPIC_AUTH_TOKEN`, or the profile that `ant auth login` saved. It
retries rate limits and overloads with backoff. It also caches the prompt,
so each step of a session pays full price only for what is new. Claude's
thinking is shown dimmed, and it is sent back with each turn so the model
keeps its reasoning between tool calls (DECISIONS.md D-026). On
`api.anthropic.com`, a request the model declines is retried on another
model by the API (server-side fallback). A gateway that speaks the Anthropic
format works with `base_url`; Anvil then sends no beta features.

## `[profiles."<model or glob>"]`

These override how a model is driven. The key is an exact model name or a glob
(`"qwen2.5-coder:*"`). When several entries match, the more specific one wins.

| Key                 | Values                                            | Meaning                                                                                                      |
| ------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `context_window`    | integer ≥ 1024                                    | Context requested from the server (Ollama `num_ctx`). Larger contexts cost RAM for the KV cache.             |
| `max_output_tokens` | integer                                           | Cap on tokens per reply.                                                                                     |
| `temperature`       | 0–2                                               | Sampling temperature.                                                                                        |
| `tool_mode`         | `"text"`, `"native"`                              | Use Anvil's text tool protocol or the server's native tool calling.                                          |
| `edit_format`       | `"search_replace"`, `"whole_file"`, `"udiff"`     | Preferred edit tool.                                                                                         |
| `tier`              | `"small"`, `"medium"`, `"large"`                  | Controls how many tools are offered and how verbose the prompts are.                                         |
| `reasoning`         | `"none"`, `"think-tags"`, `"native"`              | How the model exposes its reasoning.                                                                         |
| `effort`            | `"low"`, `"medium"`, `"high"`, `"xhigh"`, `"max"` | How much a Claude model thinks (Anthropic's `effort`). Higher is slower, costlier, and better on hard tasks. |

Claude models default to a 200K-token window, 32K output tokens (thinking
counts against it), native tool calls and `effort = "high"` (`"medium"` for
`claude-sonnet-5-5`). The models accept up to 1M tokens of context. A larger
window delays compaction but makes every request of a long session costlier:

```toml
[profiles."claude-opus-5-5"]
context_window = 400_000
effort = "xhigh"
```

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

## `[sandbox]`

Runs `run_command`, `run_tests` and the verify step in a container instead
of directly on your machine. The git tool, checkpoints and the file tools
still work on the project as before.

```toml
[sandbox]
mode = "docker"
image = "node:22-bookworm"   # needs your project's toolchain
network = false
```

| Key       | Default              | Meaning                                                                   |
| --------- | -------------------- | ------------------------------------------------------------------------- |
| `mode`    | `"off"`              | `"docker"` runs each command in a throwaway container.                    |
| `image`   | `"node:22-bookworm"` | The image. Anvil pulls it when a session starts, if it is missing.        |
| `network` | `false`              | Let commands reach the network (needed for `npm install`, `pip install`). |
| `memory`  |                      | Memory limit, e.g. `"4g"`.                                                |
| `cpus`    |                      | CPU limit, e.g. `2`.                                                      |
| `env`     | `[]`                 | Names of your environment variables to pass in. None are, by default.     |
| `command` | `"docker"`           | The container CLI. Podman works if it accepts the same `run` flags.       |

In the container:

- each command gets a fresh container (`docker run --rm`). Only files in the
  project folder carry over from one command to the next; packages installed
  outside it, such as with `npm install -g`, do not. Expect about a quarter
  of a second of overhead per command;
- the project is mounted at its own path (on Windows, at `/workspace`), and
  the command runs as your user ID, so files it creates belong to you;
- `.git` and `.anvil` are read-only. A command that could write there could
  plant a git hook or loosen Anvil's own settings, and that would run on
  your machine later;
- there is no network, all Linux capabilities are dropped, and none of your
  environment variables are visible (`HOME` is `/tmp`);
- a timeout or Ctrl-C kills the container.

If Docker is not running or the image cannot be pulled, the session does
not start: Anvil never quietly falls back to running commands on your
machine. `anvil doctor` checks the setup.

The sandbox keeps commands from touching the rest of your machine. It does
not make the project's changes safe to run: review them before you run the
code yourself. Approvals still apply; to let the agent run commands in the
sandbox without asking, add `run_command = "allow"` and `run_tests =
"allow"` to `[permissions.tools]` in your own config.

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
- `[mcp]` and `plugins`, which would start programs or load code;
- `[sandbox]`, which could turn the command sandbox off or open its network.

Everything else, including stricter permissions, applies immediately.
`anvil trust` records the project's real path in `~/.anvil/trusted.json`.
