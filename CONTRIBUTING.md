# Contributing to Anvil

Thanks for helping. Anvil's goal is a coding agent that works well with **local
models**. When a change helps a frontier model but makes things worse for a 7B
model, it is usually the wrong change. Please read [docs/DESIGN.md](docs/DESIGN.md)
first. It explains why things are shaped the way they are.

## Setup

```bash
corepack enable          # provides the pinned pnpm version
pnpm install
pnpm check               # typecheck + lint + format check + tests
pnpm anvil --help        # run the CLI from source (via tsx)
pnpm build               # bundle to packages/cli/dist/anvil.mjs
pnpm --filter @anvil/cli compile          # single-file executable for this machine (needs bun)
pnpm --filter @anvil/cli compile --all    # every release target
```

You need Node 22.13 or newer and git. To try Anvil against a real model you also
need a local model server; see the README.

## Layout

| Package              | What lives there                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `packages/core`      | Contracts (messages, provider, tools), config, agent loop, permissions, checkpoints, sessions |
| `packages/providers` | Ollama and OpenAI-compatible adapters, model profiles, the text tool-call protocol            |
| `packages/tools`     | Built-in tools, one file each; the MCP client and the Docker sandbox                          |
| `packages/index`     | tree-sitter symbol index and repo map                                                         |
| `packages/agents`    | System prompts (`prompts/*.md`) and agent definitions                                         |
| `packages/cli`       | Terminal UI, headless mode, commands, the setup wizard                                        |
| `packages/evals`     | Benchmark harness and task suite                                                              |

## Ground rules

- **Tests come with the code.** Every tool has unit tests. Agent-loop changes are
  tested with the scripted fake provider. Parser changes add a fixture taken
  from real model output when there is one.
- **No placeholders in shipped code.** No `TODO: implement`. If something is
  deferred, open an issue or add it to `docs/ROADMAP.md`.
- **Significant decisions go in `docs/DECISIONS.md`.** Write one short entry:
  context, decision, why.
- **Prompts are code.** They live in `packages/agents/prompts/*.md` with a
  `version` in the front matter. Bump the version whenever you change the
  behaviour, run `pnpm gen:prompts`, and include eval results in the PR if you
  can.
- **Small commits with clear messages.**

## Adding a tool

A tool is a single file in `packages/tools/src/` that exports a `Tool`: a name,
a description written for a small model, a Zod input schema, an example, and
`prepare()`. See [docs/writing-tools.md](docs/writing-tools.md) and any existing tool.

## Reporting model misbehaviour

The most useful bug report is a raw transcript. If a model emits a tool call
that Anvil fails to parse, please attach the exact text. It becomes a test
fixture.

## Releasing

1. Set `version` in `packages/cli/package.json` (for example `0.1.0`) and
   give that version's section in `CHANGELOG.md` a date.
2. Commit and merge to `main`.
3. Start the Release workflow, either way:
   - in the Actions tab: Release, "Run workflow" on `main`, with
     "Create a draft release" ticked;
   - or push a tag: `git tag v0.1.0 && git push origin v0.1.0` (it must
     match the version).
4. The workflow compiles the executables and runs the Linux x64, macOS arm64
   and Windows x64 ones. Then it creates a **draft** release with the
   binaries, `SHA256SUMS` and the CHANGELOG section.
5. Read the draft and publish it. Publishing a draft made from the Actions
   tab creates the tag. The tag starts the workflow again, which builds and
   tests once more but leaves the published files as they are.

The Linux arm64 and macOS x64 executables are built the same way but no
standard runner can start them, so test them by hand when you can.
