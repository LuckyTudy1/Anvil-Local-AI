# Roadmap

Milestones come from the original brief. Each one ends with something that runs
end-to-end and a report in `docs/milestones/`.

| Milestone               | Scope                                                                     | Status                                |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------------------- |
| M0 Foundations          | monorepo, config, providers, streaming chat CLI, CI                       | done: `M0.md`                         |
| M1 Single agent         | loop, file/edit/shell tools, permissions, checkpoints, TUI, text protocol | done: `M1.md`                         |
| M2 Context              | tree-sitter index, repo map, symbol tools, compaction, sessions           | done: `M2.md`                         |
| M3 Verification + evals | test runner, verify loop, loop guard, plan mode, headless, 20 evals       | done: `M3.md`                         |
| M4 Multi-agent          | orchestrator, specialists, reviewer, delegate                             | done: `M4.md`                         |
| M5 Extensibility        | skills, MCP client, plugin API, hosted providers                          | done: `M5.md`                         |
| M6 Release              | Docker sandbox, single binaries, setup wizard, docs site                  | done: `M6.md` (not tagged, see below) |

## Deferred / open issues

Items move here instead of becoming `TODO` comments in shipped code.

- **Pre-release blocker: final project name.** `anvil` collides with Foundry's
  binary (see D-002). Until it is decided: no tag, no npm package.
- **npm package** (`npx <name>`), once the name is final.
- **Code signing** of the macOS and Windows executables, so Gatekeeper and
  SmartScreen do not warn.
- **Embeddings for semantic search** (D-011). Add only when evals show retrieval
  misses. Use `nomic-embed-text` via Ollama, stored in the SQLite index.
- **Exact tokenizers** for hosted providers (tiktoken for OpenAI, the token
  counting endpoint for Anthropic) to replace the estimate where it is cheap.
- **MCP resources, prompts and OAuth** (D-024), when a server people use
  needs them.
- **Plugin hooks** into the agent loop (D-025), when an eval shows a need.
- **`reasoning_effort` for OpenAI reasoning models**, gated by profile.
- **Check final answers against the turn's tool results** (M3 run 9): an
  answer saying a file "did not exist" right after a tool said it does, or
  "tests passed" when they did not run.
- **A long-lived sandbox container** (D-027): one container per session with
  `docker exec`, so packages installed outside the project survive and
  commands start faster. It needs a reliable way to kill one command's
  process tree in the container.
- **Run evals in the Docker sandbox by default** when Docker is available, so
  a weak model's `npm install` fails fast instead of filling the task with
  `node_modules` (M4).
- **Sandboxing MCP servers and plugins.** They run on the host today, and
  only from configs the user wrote or trusted.
- **Windows shell classifier:** the classifier understands POSIX shell syntax.
  PowerShell and `cmd.exe` syntax currently fall through to "ask", which is
  safe but noisy.
