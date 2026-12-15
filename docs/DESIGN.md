# Anvil — Design

Status: living document. Last revised at M0. Decisions with their reasoning are
logged one per entry in [DECISIONS.md](./DECISIONS.md); this document describes
the system as it is meant to be.

## 1. What Anvil is

A terminal coding agent that runs against **local models by default**. You give it
a plain-English task. It reads the repo, plans, edits files, runs commands and
tests, reads failures, fixes them, and reports back. Risky steps wait for your
approval. Hosted APIs are optional adapters behind the same interface.

The hard part of the project is not the agent loop. Every agent has one. The
hard part is making the loop work when the model is a 7B–32B quantised local
model that:

- forgets the tool-call format halfway through a session,
- mangles code when it has to escape it inside JSON strings,
- gets indentation slightly wrong in edit blocks,
- calls the same failing tool forever,
- has an 8k–32k effective context window, not 200k.

Every interface below is shaped by those failure modes.

## 2. Answers to the open questions

Your brief asked me to raise architectural questions before building. You were
away and asked me to decide, so here are the answers I chose. Each one is
logged in DECISIONS.md and is cheap to reverse.

| Question                           | Decision                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Licence                            | **Apache-2.0**. It is as permissive as MIT and adds an explicit patent grant, which matters for an AI tool that companies will embed. Aider and Cline use it too.                                                                                                                                             |
| Name                               | Kept **Anvil**, but every user-visible spelling comes from one module (`packages/core/src/brand.ts`). **Collision warning:** Foundry ships a widely installed `anvil` binary (an Ethereum dev node). Decide on the final name before the first public release.                                                |
| SQLite driver                      | **`node:sqlite`** (built into Node ≥22.13), behind a small driver interface, instead of `better-sqlite3`. `better-sqlite3` is a native addon: it needs node-gyp on Windows and does not work with `bun build --compile`. Bun implements `node:sqlite` too, so the single binary uses the same driver (D-028). |
| TypeScript version                 | **6.0.x**, not 7.x. `typescript-eslint` (needed for type-aware lint rules such as `no-floating-promises`) supports `<6.1`.                                                                                                                                                                                    |
| Package builds                     | Workspace packages export their TypeScript source (the "internal packages" pattern). Dev runs through `tsx`, tests through Vitest, and releases are bundled by esbuild, later `bun build --compile`. There is no per-package `tsc` emit step to keep in order.                                                |
| Where the provider interface lives | In `@anvil/core` (`core/src/model.ts`), re-exported by `@anvil/providers`. The agent loop in core needs the contract, so the contract has to live in core or below it. Putting it in providers would create a cycle.                                                                                          |

## 3. Pushback: where the brief is wrong or too optimistic

1. **7B models will not drive full multi-step feature work reliably.** They can
   do single-file edits, small fixes and "add this function" with the
   constrained tool set described below. "Add JWT auth to this Express API"
   needs 14B+, realistically 32B. I've designed for 7B to _degrade gracefully_
   (fewer tools, shorter prompts, stricter formats) rather than claiming it
   works. The evals will publish real numbers per model size.
2. **Multi-agent will probably hurt small models.** Every hand-off loses
   information, and summaries written by a 7B model are lossy. M4 keeps
   single-agent as the default for small profiles unless the evals show
   otherwise. The brief already asks for this measurement; I'm predicting the
   result up front.
3. **Native tool calling is not automatically better.** With native tools, code
   has to sit inside JSON strings (`"\n    return x;\n"`), and Aider's benchmarks
   showed models write worse code that way. Anvil's text protocol carries
   parameter values as **raw text between tags**, so nothing gets escaped. The
   per-model profile picks `native` or `text`. Local profiles default to
   `text`, and the evals decide which is better.
4. **Tool count matters more than tool quality.** Small models get noticeably
   worse beyond about 8–10 tools in the prompt. Tools are therefore _tiered_: a
   core set is always present, and the rest (`git`, symbol tools, `web_fetch`,
   `apply_patch`, …) are enabled per agent and per model tier.
5. **`apply_patch` (unified diff) is a trap for small models.** They cannot
   count hunk line numbers. It stays, but it is only offered to profiles that
   opt in. The applier ignores hunk line numbers and matches on context, like
   Aider's udiff.
6. **"Every change is reversible" only holds for files.** Checkpoints restore
   the project tree. They cannot undo `npm publish`, a DB migration against a
   real database, or `git push`. That is why any shell command that writes or
   touches the network needs approval. The docs say this plainly.
7. **Embeddings are deferred** until the evals show that ripgrep, symbol search
   and the repo map are not enough. Embeddings add an Ollama dependency, an
   index-freshness problem and a second ranking signal to tune. They are listed
   in ROADMAP.md, not in M2.
8. **The reviewer agent should not run on every task.** On a CPU-bound laptop it
   doubles wall time. Default is `reviewer = "auto"`: it runs when the diff
   touches more than one file or more than about 40 changed lines.
9. **The project config is an attack surface.** The brief has a per-project
   `.anvil/config.toml`. A malicious repo could ship one that sets
   `permissions.default = "allow"`, or points the provider at an attacker's
   server and exfiltrates your code. **An untrusted project's config can only
   tighten settings.** Provider definitions and permission loosening from a
   project file are ignored until you run `anvil trust` (see §9).

## 4. Package layout and dependency graph

```
packages/
  core/       contracts (messages, model provider, tool), config, agent loop,
              permissions, sandbox, checkpoints, sessions, context manager
  providers/  ollama, openai-compatible (LM Studio, llama.cpp, vLLM), model
              profiles, local-server detection, text tool-call protocol
  tools/      built-in tools; one file per tool, each with Zod schema + tests
  index/      tree-sitter symbol index, repo map ranking
  agents/     system prompts (versioned files), orchestrator, specialists
  cli/        Ink TUI, slash commands, headless mode, arg parsing
  evals/      benchmark harness + task suite
```

```
cli ──► agents ──► core ◄── providers
  │       │         ▲  ▲
  │       └──► tools ┘  │
  └──► index ───────────┘
evals ──► cli (headless entrypoint)
```

`core` has no dependency on any other workspace package. Everything else
depends on core's contracts.

## 5. Core contracts

### 5.1 Messages (protocol-agnostic)

```ts
type Message =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string; isError?: boolean };
```

The history is stored in this canonical form. Each provider adapter renders it
to the wire format: OpenAI `tool_calls`, Ollama `tool_name`, or the text
protocol. With the text protocol, tool results become user messages wrapped in
`<tool_result>` tags. As a result, switching models mid-session works.

### 5.2 Model provider

```ts
interface ModelProvider {
  readonly id: string;
  listModels(signal?): Promise<ModelInfo[]>;
  chat(req: ChatRequest, signal?: AbortSignal): AsyncIterable<ChatEvent>;
}
type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string } // <think> blocks, reasoning_content
  | { type: 'tool_call'; call: ToolCall } // always complete, never partial
  | { type: 'tool_call_error'; raw: string; error: string } // malformed call
  | { type: 'usage'; usage: Usage }
  | { type: 'done'; stopReason: StopReason };
```

`tool_call` events are emitted only once a call is complete and parsed. The
agent loop never sees partial JSON. Parse failures surface as
`tool_call_error`, and the loop feeds them back to the model as a corrective
tool result with a concrete example. They never throw.

### 5.3 Model profiles

A profile describes how to drive a model, not what the model is:

```ts
interface ModelProfile {
  contextWindow: number; // what we send as num_ctx; Ollama's default is tiny
  maxOutputTokens: number;
  temperature: number;
  toolMode: 'native' | 'text';
  editFormat: 'search_replace' | 'whole_file' | 'udiff';
  tier: 'small' | 'medium' | 'large'; // drives tool count + prompt verbosity
  reasoning: 'none' | 'think-tags' | 'native';
}
```

Built-in profiles match by model-name pattern (`qwen2.5-coder:*7b*`,
`qwen3-coder*`, `deepseek-coder-v2*`, `codestral*`, `llama3.*`, `gemma3*`, …).
The most specific match wins, then user overrides from config. For an unknown
model, Ollama's `/api/show` (context length and the `tools` capability) fills
in what it can.

### 5.4 Tools

```ts
interface Tool<I> {
  name: string;
  description: string; // written for a 7B reader: short, imperative, one example
  input: z.ZodType<I>;
  example?: Record<string, string>; // rendered as a literal call in the text protocol
  aliases?: Record<string, string>; // e.g. old_string → search, file_path → path
  kind: 'read' | 'write' | 'exec' | 'network' | 'meta';
  tier: 'core' | 'extended';
  execute(input: I, ctx: ToolContext): Promise<ToolResult>;
}
```

The kind decides the default permission. `aliases` accept argument names that
models learned from other agents (`old_string`, `file_path`, `filepath`, …).
Adding a tool means adding one file that exports one `Tool`.

## 6. The text tool-call protocol

Used when `toolMode = 'text'`, and **always** run as a fallback over the text
of native-mode responses, because local servers sometimes leak tool calls
into `content`.

The format taught to the model:

```
<tool_call name="edit_file">
<path>src/server.ts</path>
<search>
app.listen(3000);
</search>
<replace>
app.listen(Number(process.env.PORT ?? 3000));
</replace>
</tool_call>
```

Parameter values are raw text, with no quoting or escaping. Exactly one leading
and one trailing newline are stripped, and indentation is preserved.
Scalar values are coerced to the schema type (`"42"` → `42`, `"true"` → `true`).

The parser is streaming and tolerant. It also accepts formats models already
know, so a model that slips into its training-time habit still works:

| Accepted input                                        | Origin            |
| ----------------------------------------------------- | ----------------- |
| `<tool_call name="x"><p>v</p></tool_call>`            | Anvil canonical   |
| `<tool_call>{"name":"x","arguments":{…}}</tool_call>` | Hermes / Qwen 2.5 |
| `<function=x><parameter=p>v</parameter></function>`   | Qwen3-Coder       |
| `<x><p>v</p></x>` where `x` is a known tool           | Cline-style       |
| ` ```json {"name":"x","arguments":{…}} ``` `          | generic           |

Repairs: unclosed `</tool_call>` or parameter tags at end of message; markdown
fences around the call or around a whole parameter value; JSON with trailing
commas, single quotes, unquoted keys, `True/False/None`, or missing closing
braces; tool names in camelCase, kebab-case or the wrong case; argument
aliases. Anything after a hallucinated `<tool_result` is discarded, and
`<tool_result` is also sent as a stop sequence. Qwen3-style `<think>` blocks
are split out as `reasoning` events.

## 7. Editing

`edit_file` takes one or more search/replace pairs. Matching is a cascade, and
the first unique match wins:

1. exact substring;
2. ignoring trailing whitespace per line;
3. ignoring indentation: compare with leading whitespace stripped, then
   **re-indent the replacement** by the indentation delta of the matched block;
4. ignoring blank-line differences.

There is no fuzzy matching beyond whitespace. A "similar enough" match that
differs in tokens is how agents silently corrupt files. Instead, a failed match
returns an error with the **closest region** of the file: line numbers, a
similarity score, and the actual text. Small models fix their search block on
the next try when they can see the real text. An ambiguous match is rejected
with the line numbers of every candidate.

Guards that catch common weak-model mistakes:

- A replacement or full-file write that contains elision comments
  (`// ... existing code ...`, `# rest of file unchanged`) on an existing file
  is rejected with an explanation.
- `write_file` on an existing file must have read it first in this session,
  otherwise it is rejected. This prevents "rewrite the file from memory".
- An edit is applied in memory, checked for no-ops, then written atomically.

## 8. Agent loop

```
turn(user msg):
  checkpoint.ensure()          # lazily, before the first write of the turn
  for step in 1..maxSteps:
    events = provider.chat(context.build())       # build = system + map + memory + window
    stream text/reasoning to UI
    if no tool calls: break                       # the model answered
    for call in calls:
      loopGuard.check(call)                       # same call 3x / same error 3x
      decision = permissions.check(call)          # allow | ask (UI) | deny
      result = tool.execute(...)                  # truncated to a budget
      append tool result
    if verifier.shouldRun(): run build/test, feed failures back (capped retries, M3)
```

- **Interrupts:** each turn owns an `AbortController`. Pressing Esc aborts the
  stream and any running command. Guidance the user types during a run is
  queued and injected before the next model call.
- **Loop guard:** a fingerprint of `name + canonical args`. On the third
  repeat, a corrective message is sent to the model ("you have called X with
  the same arguments 3 times; it returned …; try a different approach"). On
  the fifth, the run stops and asks the user.
- **Budget:** max steps per turn (default 40), with a soft warning to the model
  at 80%.
- **Grounding (added in M1, after the first real-model run):**
  - In text mode, prose after a finished tool call ends the reply, so the
    model cannot act on tool results it has only predicted (D-013).
  - A reply that only announces an action ("I'll now edit…") is nudged to
    call the tool.
  - When a turn would end with no file changed, an answer that claims changes,
    or that answers a change request with a code block, is sent back once with
    a correction (D-014).
  - These nudges share a budget of two per turn.
- **Context fitting (M1):** before each model call, old tool results beyond
  the four most recent are replaced with one-line stubs, oldest first, until
  the prompt fits. The stored history is untouched. Summarising compaction
  (M2) is described in §10.

## 9. Safety

- **Sandbox:** every path argument resolves against the project root. The
  nearest existing ancestor is `realpath`-ed and must stay inside the root's
  realpath, so symlink escapes and `../` are blocked. Writes into `.git/` are
  blocked. Reads outside the root are blocked too, so the agent cannot read
  `~/.ssh`.
- **Permissions:** each tool has `allow | ask | deny`, with a default by kind:
  read → allow, write → ask, exec → classifier, network → ask. Configurable
  globally and per project.
- **Shell classifier:** the command is tokenised respecting quotes, split on
  `&& || ; |`, and each segment is classified. Read-only programs and known
  test runners are allowed. Redirection (`>`), `$(…)`, backticks, unknown
  programs, installs, network tools and `sudo` need approval. A hard denylist
  (`rm -rf /` and `~`, `mkfs`, `dd of=/dev/…`, fork bombs, `curl … | sh`,
  `chmod -R 777 /`, `shutdown`) is refused outright.
- **Project trust:** an untrusted project's `.anvil/config.toml` may only
  tighten permissions. It cannot define or redirect providers, set anything to
  `allow`, or add shell allow rules. `anvil trust` records the project's
  realpath in `~/.anvil/trusted.json`. `ANVIL.md` is injected into the prompt
  regardless, and the permission system is the actual defense against prompt
  injection.
- **Checkpoints:** a _shadow_ git repository at
  `~/.anvil/checkpoints/<hash-of-root>`, with `GIT_DIR` pointed at it and the
  work tree at the project. It never touches your repo, branch, index or stash,
  and it works in folders that aren't git repos. It honours `.gitignore` and
  always excludes `node_modules`, `.anvil` and similar. `/undo` restores the
  checkpoint from before the last writing turn, using `read-tree -u --reset`,
  which also deletes files the turn created. `/rewind` restores any checkpoint.
- **No silent egress:** only providers you configured globally are contacted.
  `web_fetch` is off by default.
- **Command sandbox (M6, opt-in):** with `sandbox.mode = "docker"`, shell
  commands and test runs each get a throwaway container. It sees only the
  project, has no network and none of your environment variables, and
  cannot write to `.git` or `.anvil`, which would let it run code on the host
  later through a git hook or a looser config. If Docker is not available,
  the session fails to start rather than run the commands on the host
  (D-027).

## 10. Context management (M2)

The context sent on every step, in order:

1. the system prompt (versioned file), plus a tool section in text mode;
2. `~/.anvil/ANVIL.md` and the project's `ANVIL.md` (or `AGENTS.md`);
3. the **repo map**: the most-used definitions with their signatures and line
   numbers. Ranking is by PageRank over the graph of which file uses names
   that another file defines. The map is sized to a token budget: 1k, 2k or
   4k tokens by tier, at most 10% of the context window. It is built once per
   session and rebuilt on `/clear` and `/map`, so local servers can reuse
   their prompt cache (D-019). `find_symbol` and `file_outline` query the live
   index when the model needs current or deeper information;
4. after compaction, a **summary** of the earlier conversation (task, done,
   findings, problems, next), with the user's current request quoted word
   for word;
5. the recent messages.

**Fitting** happens before every model call. Tool results older than the four
most recent are replaced by one-line stubs ("[read_file result removed to
save context]"), oldest first, until the prompt fits. This is cheap and often
enough. **Compaction** triggers when the fitted prompt still exceeds 90% of
the input budget, or on `/compact`. The model summarises everything except
the most recent ~35% of the history (`prompts/compact.md`). If that fails,
the turn continues on the stubbed history with a warning (D-020).

An earlier draft planned a JSON working-memory structure validated with Zod.
7B models rarely produced valid JSON for it. A Markdown summary under fixed
headings is as useful to the next step and never fails to parse.

**Token counting** estimates about 3.5 characters per token and recalibrates
from the prompt token count the server reports (D-012). Bundling five
tokenizers is not worth the bloat for a budget check. `/context` shows the
total and its split: system prompt (with repo map), tools and conversation.

**Languages without a bundled grammar** (GDScript, Lua) use a regex symbol
extractor (`func`, `class_name`, `signal`, `local function`, …), so the game
domain still gets a repo map.

## 11. Testing strategy

- Every tool has unit tests against a temporary directory.
- The agent loop is tested with a `ScriptedProvider` that replays a script of
  `ChatEvent`s and asserts on the messages it received.
- The text protocol parser has a corpus of real malformed outputs from small
  models, kept as test fixtures and grown whenever we see a new failure in the
  wild.
- The providers are tested against an in-process fake HTTP server that speaks
  Ollama NDJSON and OpenAI SSE.
- The evals (M3+) are the integration test for "does this actually work with
  model X".

## 12. M0 plan

1. Monorepo: pnpm workspaces, strict TypeScript 6, ESLint (type-aware) with
   Prettier, Vitest, and GitHub Actions on ubuntu, macos and windows.
2. `@anvil/core`: brand constants, message/provider/tool contracts, config
   schema (Zod) and TOML loader with global and project merge, file-attributed
   errors, and the untrusted-project restrictions.
3. `@anvil/providers`: NDJSON and SSE stream readers, Ollama adapter,
   OpenAI-compatible adapter, built-in model profiles, and local server
   detection (Ollama :11434, LM Studio :1234, llama.cpp :8080).
4. `@anvil/cli`: `anvil` streaming chat REPL, `anvil models`, `anvil doctor`
   (shows the detected servers and the resolved config), `--model` and
   `--provider` flags.
5. README, LICENSE (Apache-2.0), CONTRIBUTING, DECISIONS, ROADMAP.
6. Verification: unit tests, plus a real streaming chat against a local
   llama.cpp OpenAI-compatible server running a small Qwen model.
