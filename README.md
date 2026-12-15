# Anvil

**A local-first coding agent for your terminal.** Give it a task in plain English.
Anvil reads your code, plans, edits files, runs commands and tests, fixes what
breaks, and reports back. It runs against models on **your own machine** by
default, through Ollama, LM Studio, llama.cpp or vLLM. You need no API key and
no code leaves the machine.

> **Status: early development.** Milestone progress is tracked in
> [docs/ROADMAP.md](docs/ROADMAP.md), and per-milestone reports are in
> [docs/milestones/](docs/milestones/). The architecture is described in
> [docs/DESIGN.md](docs/DESIGN.md).

## Why another coding agent?

Most agents are built for frontier models and stop working when you point them
at a 7B–32B model on a laptop. Anvil is designed around the failure modes of
small models:

- **A text tool protocol with no JSON escaping.** Code goes between tags exactly
  as it should appear in the file. The parser also accepts the formats models
  were trained on (Hermes, Qwen3-Coder, Cline), and repairs unclosed tags,
  fences and broken JSON.
- **Search/replace edits that tolerate whitespace drift.** When a search block
  does not match, the error shows the model the real text it was trying to hit.
- **Per-model profiles.** Each profile sets the context window Anvil actually
  requests (Ollama's default is tiny and it truncates silently), the
  temperature, the tool mode and the edit format.
- **Safe by default.** Every file operation is sandboxed to the project. Shell
  commands go through a permission classifier. Git checkpoints are kept outside
  your repo, and `/undo` restores them.

## Quick start

You need Node 22.13+ and a local model server.

```bash
# 1. A model server. Ollama is the easiest:
ollama pull qwen2.5-coder:7b        # or :14b / :32b if you have the memory

# 2. Anvil, from source for now:
git clone <this repo> anvil && cd anvil
corepack enable && pnpm install && pnpm build
node packages/cli/dist/anvil.mjs doctor     # checks what it can see

# 3. In your project:
cd ~/code/my-project
node ~/anvil/packages/cli/dist/anvil.mjs
```

On first run Anvil probes `localhost` for Ollama (:11434), LM Studio (:1234)
and llama.cpp (:8080), lists the models it finds, and offers to save your choice
to `~/.anvil/config.toml`.

## Using it

```
› add a --json flag to the export command and a test for it
```

Anvil reads the relevant files, proposes edits and commands, and shows every
diff before it is written. Approve with `y`, approve for the rest of the
session with `a`, or press `n` and say what to do instead. Read-only actions
and safe commands, such as `git status`, test runners, linters and builds, run
without asking. Anything that changes files, installs packages or uses the
network asks first.

| Key / command         |                                                         |
| --------------------- | ------------------------------------------------------- |
| `Esc`                 | interrupt the agent                                     |
| typing while it works | guidance, read before its next step                     |
| `Ctrl+O`              | toggle full tool output                                 |
| `/undo`               | restore files to before the last turn that changed them |
| `/clear`              | new conversation (files untouched)                      |
| `/context`            | how full the context window is                          |
| `/help`               | everything else                                         |

Without the UI, for scripts and CI:

```bash
anvil -p "explain what src/cache.ts does" > answer.md
anvil -p "fix the failing test in test/date.test.ts" --yes   # approve edits and commands
git diff | anvil -p "write a commit message for this diff"
```

The answer goes to stdout and the progress goes to stderr. Without `--yes`,
an action that would ask for approval is declined, and the model is told so.
`--trace run.jsonl` logs every tool call and result.

## Configuration

Global settings go in `~/.anvil/config.toml` and per-project settings in
`.anvil/config.toml`. See [docs/configuration.md](docs/configuration.md).

```toml
[model]
provider = "ollama"
name = "qwen2.5-coder:14b"

[profiles."qwen2.5-coder:14b"]
context_window = 24576   # raise if you have the RAM
```

A project's own config can only make settings **stricter** until you run
`anvil trust` in it. This stops a cloned repo from granting itself shell access
or redirecting your code to someone else's server.

## Development

```bash
pnpm install
pnpm check          # typecheck, lint, format, tests
pnpm anvil          # run from source
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)
