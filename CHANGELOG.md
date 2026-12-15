# Changelog

All notable changes. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/).

## 0.1.0 (unreleased)

The first release. Before it is tagged, the project needs its final name:
`anvil` collides with Foundry's binary (docs/ROADMAP.md, D-002).

### Agent

- An agent loop with approvals, lazy git checkpoints outside your repository
  and `/undo`, a loop guard, context fitting and summarising compaction.
- Tools: read, write and edit files (search/replace that tolerates whitespace
  drift and explains near-misses), list, glob, grep, shell commands, tests,
  git, a task list and questions to the user.
- A text tool protocol for small models: code goes between tags with no JSON
  escaping, and Hermes, Qwen3-Coder and Cline formats are understood and
  repaired.
- Self-checks: after a turn that changed files, the tests run and failures go
  back to the model; edits that break syntax or delete a function are flagged.
- Plan mode (`--plan`, `/plan`, Shift+Tab): investigate and propose, change
  nothing.
- Multi-agent mode: an orchestrator delegates to web, backend and game
  specialists, and a read-only reviewer checks larger changes.

### Context

- A tree-sitter index of 12 languages, a ranked repo map in the system
  prompt, and `find_symbol` and `file_outline` tools.
- `ANVIL.md` / `AGENTS.md` instructions, and `/init` to write one.
- Sessions saved in SQLite: `anvil -c`, `anvil -r <id>`, `anvil sessions`.

### Models

- Ollama and OpenAI-compatible servers (LM Studio, llama.cpp, vLLM), with
  per-model profiles for the context window, temperature, tool mode and edit
  format.
- Hosted providers: Anthropic through its SDK, with adaptive thinking kept
  across tool calls and prompt caching; OpenAI, OpenRouter, Groq and DeepSeek
  as presets.

### Extending

- Skills in `.anvil/skills` and `~/.anvil/skills`.
- An MCP client (stdio and Streamable HTTP), tools only.
- JavaScript plugins that add tools.

### Safety

- File access is confined to the project, `.git` and `.anvil` are
  write-protected, and shell commands go through a permission classifier.
- A project's own config can only make settings stricter until you run
  `anvil trust`.
- An optional Docker sandbox for commands: one throwaway container per
  command, no network, read-only `.git` and `.anvil`, no host environment.

### Tooling

- `anvil setup` picks a model by memory and detected servers, can download
  it through Ollama, configures hosted providers and the sandbox.
- `anvil doctor`, `anvil models`, `anvil map`, headless `-p` with `--yes` and
  `--trace`.
- Single-file executables for Linux, macOS and Windows (x64 and arm64), and
  an eval harness with 20 tasks (`pnpm eval`).
