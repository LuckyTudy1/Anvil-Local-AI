# Decision log

One entry per significant decision. The newest entries are at the bottom. Each
entry follows the format: context → decision → why → how to revisit.

---

### D-001 · Licence: Apache-2.0

**Context:** The brief asked MIT or Apache-2.0. The owner was unavailable and
told me to decide.
**Decision:** Apache-2.0.
**Why:** It is just as permissive as MIT and adds an explicit patent grant and
contribution terms, which matters for an AI tool that companies will embed.
It is the same licence Aider and Cline use.
**Revisit:** Switching to MIT before outside contributions land is trivial.
After that, it needs contributor consent.

### D-002 · Name stays "Anvil", centralised in one module

**Decision:** Every user-visible name (CLI binary, config dir `~/.anvil`,
`ANVIL.md`, env var prefix `ANVIL_`) is derived from
`packages/core/src/brand.ts`.
**Why:** The brief calls the name a placeholder. **Collision:** Foundry
(Ethereum tooling) ships a widely installed `anvil` binary. Two `anvil`s on
`PATH` will bite users. Settled for 0.1.0 by D-029: the name stays.

### D-003 · `node:sqlite` instead of `better-sqlite3`

**Decision:** Storage goes through a small `SqlDriver` interface backed by
Node's built-in `node:sqlite`.
**Why:** `better-sqlite3` is a native addon. It needs a compiler toolchain on
Windows, breaks on Node ABI bumps, and cannot be embedded in
`bun build --compile`. `node:sqlite` has no flag since Node 22.13, and its API
is close enough to `bun:sqlite` that the single-binary build can swap drivers.
The cost is an `ExperimentalWarning` that we filter, and an API that may
shift. The interface is the hedge.

### D-004 · TypeScript 6.0, not 7.x

**Why:** `typescript-eslint` peers on `typescript <6.1`, and type-aware lint
rules (`no-floating-promises`, `no-misused-promises`) are essential in an
async agent where a dropped promise is a hung run.

### D-005 · Internal packages export TS source; esbuild bundles the CLI

**Decision:** The `exports` of each workspace package point to `src/index.ts`.
The CLI runs via `tsx` in dev and is bundled by esbuild for release. `tsc` is
only used for type-checking (one root `tsconfig.json`, `noEmit`).
**Why:** There is no build-order dependency between packages, edits are
instantly visible across them, and there is a single source of truth for the
release bundle (which `bun build --compile` consumes later).

### D-006 · Provider contract lives in `@anvil/core`

**Why:** The agent loop in core consumes it. Defining it in `providers` would
make core depend on providers and create a cycle. `@anvil/providers`
re-exports the types so the brief's layout still reads naturally.

### D-007 · Text tool protocol with raw-text parameters is the default for local models

**Why:** Native tool calling forces code into JSON strings, which degrades
small-model code quality and invites escaping errors. In the XML-ish format,
parameter values are raw text. The parser also accepts the Hermes, Qwen3-Coder
and Cline formats, so models that slip into their training habits still work.
**Revisit:** The evals compare `native` and `text` per model, and profiles
flip based on the data.

### D-008 · Edit matching tolerates whitespace only

**Why:** Token-level fuzzy matching ("95% similar") is how agents silently
corrupt files. Whitespace and indentation drift is the overwhelmingly common
small-model error and is safe to correct. For everything else, the error
message shows the closest actual text so the model can retry.

### D-009 · Checkpoints use a shadow git repo outside the project

**Why:** The checkpoints never touch the user's branches, index, stash or
history, and they work in non-git folders. Restoring with
`read-tree -u --reset` also removes files that the turn created.

### D-010 · Untrusted project config can only tighten

**Why:** A repo-supplied `.anvil/config.toml` that loosens permissions or
redirects the provider URL is a remote-code-execution and code-exfiltration
vector. Projects are trusted explicitly with `anvil trust`.

### D-011 · Embeddings deferred past M2

**Why:** Ripgrep, the symbol index and the ranked repo map cover most
retrieval. Embeddings add an index-freshness problem and a runtime dependency.
They will be added only if the evals show retrieval failures that the cheaper
methods miss.

### D-012 · Token counting by calibrated estimate

**Why:** An exact count needs the model's own tokenizer, and local models use
many different ones. The budget logic only needs to be accurate to about
10%. The estimator is recalibrated from server-reported prompt token counts
during the session.

### D-013 · In text mode, prose after a tool call ends the reply

**Context:** In the first end-to-end run, qwen2.5-coder-7b wrote
`read_file`, then kept going ("After reading the file, we can add…"), wrote
the new code in a Markdown block, "ran" the tests and reported success. It
was predicting tool results it had not seen.

**Decision:** Once a tool call has closed, the first non-whitespace prose
ends the reply. The stream is closed, which also stops generation on the
server. Consecutive tool calls (parallel reads) still work. Native
tool-calling mode is unaffected, because there the server decides.

**Cost:** One extra round trip when a strong model writes "and also…"
between calls. That is cheap next to acting on invented results.

### D-014 · Correct unapplied and claimed-but-missing changes

**Decision:** When a turn is about to end with no file changed, the agent
sends one correction (at most two nudges per turn in total) in either of
these cases:

- The answer claims changes ("I have added…", "- Updated …").
- The user asked for a change (not a question) and the answer contains a
  code block.

**Why:** Weak models often reply with code instead of an edit, then state
that it is done. The check is cheap and only fires when nothing changed, so
correct answers are unaffected. It is a heuristic: its regexes are tested,
and the M3 eval suite measures it.

### D-015 · Only an explicit key approves an action

**Decision:** The approval prompt accepts `y` (yes), `a` (yes for this
session), `n` (no, then optional feedback) and Esc (stop). Enter does not
approve.

**Why:** The prompt can appear while the user is typing guidance, and a
stray Enter must not run a command.

### D-016 · Non-interactive runs decline approvals unless `--yes`

**Decision:** In `anvil -p` mode and with piped input, an action that would
ask is declined. The model is told that nobody can approve it, so it
finishes what it can and explains the rest. `--yes` approves such actions.
Hard-denied commands (D-007) stay denied even with `--yes`. The answer goes
to stdout; tool activity, diffs and notices go to stderr.

### D-017 · The TUI prints finished output into the scrollback

**Decision:** Finished entries go through Ink's `<Static>`. They are written
once to the normal terminal scrollback and never redrawn. Only the in-flight
entries, the prompt and the status bar are live.

**Why:** The terminal's own scrollback, search and copy keep working, and
redraw cost does not grow with the length of the session. The cost is that
Ctrl+O (full output) applies to entries printed after the toggle, not to
ones already in the scrollback. The UI state lives in a plain
`UiController` class, so all of the behaviour is tested without a terminal.

### D-018 · Tree-sitter through `@vscode/tree-sitter-wasm`

**Decision:** The code index uses the `web-tree-sitter` runtime and grammars
that `@vscode/tree-sitter-wasm` ships (MIT, maintained by the VS Code team).
Definitions are found by node type for each language, and references are
every identifier node. GDScript and Lua have no grammar there and use a
regex fallback.

**Why:** Grammar `.wasm` files must match the runtime's ABI. Separate
`tree-sitter-*` npm packages each pin their own versions, often ship no
`.wasm`, and break in combination. This package builds the runtime and 11
grammars (TypeScript, TSX, JavaScript, Python, Go, Rust, Java, C#, C++,
Ruby, PHP) together. It needs no native build, so `bun build --compile` (M6)
stays possible. The bundle copies the `.wasm` files into `dist/wasm/`.

**Trade-off:** Treating every identifier as a reference over-counts. A local
variable named `text` looks like a use of any `text` defined elsewhere.
Ranking weights compensate (D-019). Aider's tag queries count only call and
type references, which is more precise, but they need a hand-written query
for each language.

### D-019 · The repo map is built once per session, into the system prompt

**Decision:** At session start, Anvil indexes the project and puts a ranked
map of definitions in the system prompt. The ranking is PageRank over "file
A uses a name that file B defines", as in Aider. The budget is 1k tokens for
small models, 2k for medium and 4k for large, capped at 10% of the context
window. The map is rebuilt only on `/clear` and `/map`, not every turn.
`find_symbol` and `file_outline` read the live index for current
information. `anvil map [names…]` prints the map.

**Why:** Local servers (llama.cpp, Ollama, LM Studio) reuse their KV cache
for a matching prompt prefix. On CPU, prompt processing runs at about 30
tokens/s, so a system prompt that changed every turn would cost a minute or
more per step. Aider re-ranks the map for every message, which suits hosted
models but not this hardware.

**Ranking weights:** Definitions other files cannot use get ×0.02: TS
`private` and `protected` members, and unexported top-level names in
modules that have exports. Definitions in test files get ×0.05, and short
lowercase member names (`get`, `set`, `push`) get ×0.1. Penalised edges keep
their low weight instead of being normalised up. A file's leftover rank
restarts like a dangling node's, so a file whose only edge points at a
private `set()` does not pass all its rank to it.

### D-020 · Sessions in SQLite, and compaction by summary

**Decision:** Conversations are saved after every turn to
`~/.anvil/sessions.db` through `node:sqlite`. `-c` continues the latest
session in this project and `-r <id>` resumes a chosen one. When the
estimated prompt passes 90% of the input budget, the agent summarises the
older part of the history (`prompts/compact.md`). It keeps the most recent
~35% verbatim and repeats the user's current request word for word.
`/compact` does this on demand.

**Why:** `node:sqlite` is built into Node 22, so there is no native
dependency. Its ExperimentalWarning is suppressed only for that import.
Summarising beats dropping old turns: a 7B model loses the task as soon as
the original request falls out of context. Repeating the request verbatim
stops the summary from paraphrasing the task into something else. The tail
never starts with a tool result, which strict chat templates reject.

### D-021 · Anvil checks the work itself: tests, edit warnings, a task list

**Decision:** Three checks run without the model asking for them, and plan
mode lets the user approve a plan before anything changes.

- **Automatic tests.** If files changed since the tests last ran and the
  model says it is finished, the agent calls `run_tests` itself. Failures go
  back to the model as a user message, at most `verify.max_rounds` times
  (default 2). The test command comes from `verify.test_command` or is
  detected: `package.json` scripts (with the lockfile's package manager),
  Cargo, Go, Deno, pytest, then a Makefile `test:` target. Projects without
  tests are skipped. Output is cut to failure lines with context, plus the
  tail.
- **Edit warnings.** After `edit_file` and `write_file`, Anvil checks the new
  file. It warns when a definition now appears twice. It also warns when a
  file that parsed before has a tree-sitter syntax error, naming the line.
- **Task list.** `update_todos` takes a plain-text checklist. If the model
  ends a turn with open items on a list it wrote that turn, it is sent back
  once.
- **Plan mode.** `/plan`, Shift+Tab and `--plan` allow only read and meta
  tools. `/act` carries out the plan.

**Why:** In real runs a 7B model said "done" after edits that broke the file.
It pasted the whole function again inside `<replace>`, leaving two
`median()` definitions and a syntax error. It also stopped before running
the tests. Each check costs nothing when the work is right, and it turns a
silent failure into an error message the model can act on. Anvil calls
the `run_tests` tool rather than running the command out of sight, so the
call and its result sit in the history like any other call and the model
sees exactly what failed.

**Alternatives:** A reviewer model on every turn is too slow on CPU; it is
M4's reviewer specialist instead. Lint and type-check commands as a second
check are left to `verify.test_command`, which can chain them.

### D-022 · Multi-agent: a lead that cannot edit, specialists with fresh contexts

**Decision:** With `agent.multi_agent` on, the lead agent gets the
orchestrator prompt. Its tools can look, test, keep a task list, ask and
`delegate`, but not edit. `delegate` runs one sub-task on a new agent:

- The specialist (web, backend, game or general) gets the coding prompt plus
  a domain section, and an empty conversation holding only the task text.
- It shares the session's model, sandbox, permissions and approvals, and
  has its own step limit.
- Its tool calls stream into the UI under the delegate call, and its diffs
  come back with the result.
- The lead's checkpoint is taken before the call runs, so `/undo` reverts
  everything the specialist did.

The reviewer is a separate read-only agent. It runs at the end of a turn
per `agent.reviewer`: `auto` means more than one file or 40 changed lines.
Only a `CHANGES` verdict with listed problems sends the model back, once.

The default is `auto`: multi-agent for large models only, single agent
otherwise.

**Why:**

- **A lead that cannot edit.** If the lead can edit, a model given the
  choice does the work itself, and "multi-agent" would only measure the
  overhead of an unused tool.
- **Fresh contexts.** These are the point of delegating. A specialist sees
  only its task, so a long investigation does not crowd out its edits.
- **The cost.** On a local server, switching between the lead's prompt and
  a specialist's invalidates the prompt cache. Each hand-off costs a full
  prompt re-read: minutes on CPU. That is the price the evals have to
  justify.
- **The verdict format.** It is fixed and parsed leniently, because a 7B
  reviewer that cannot format its answer must not block a correct change.

**Alternatives:**

- Parallel specialists: one local GPU runs one model at a time, so they
  gain nothing.
- A shared scratchpad between agents: more context for every agent, which
  is what delegation is meant to avoid.
- Specialists choosing their own tools: not needed until the evals show a
  domain missing a tool.

### D-023 · Skills are listed in the prompt and loaded on demand

**Decision:** A skill is a folder with a `SKILL.md` (front matter `name`
and `description`, then instructions), under `.anvil/skills/` or
`~/.anvil/skills/`. The system prompt lists one line per skill. The `skill`
tool returns the full text, or another file from the skill's folder.

**Why:** Twenty skills pasted into the prompt would cost thousands of
tokens on every request, which a 7B model with an 8K context cannot afford.
A one-line index lets the model pick the skill when it needs it. The format
is the one other agents already use, so existing skills work unchanged. A
skill is only text, so a project's skills need no trust.

**Alternatives:** Matching skills to the request by keywords or
embeddings before the model sees it: more machinery, and a wrong match is
invisible. Skills as slash commands only: the model could not reach for one
on its own.

### D-024 · An MCP client with no SDK, tools only

**Decision:** Anvil's MCP client is about 550 lines in `@anvil/tools`. It
speaks JSON-RPC over stdio and Streamable HTTP, protocol `2025-06-18`, and
supports tools only. Each MCP tool becomes an Anvil tool of kind `network`
named `<server>_<tool>`, with the server's JSON Schema sent unchanged. It
asks before every call unless the user allows it. Servers start in parallel
at session start, and one that fails is reported and skipped.

**Why:** Tools are what a coding agent uses. Resources and prompts overlap
with `read_file` and skills, and sampling would let a server spend the
user's local model. The official SDK would add a large dependency tree to a
single-file binary, for the few messages Anvil needs. Treating every call as
`network` errs on the side of asking. The server's `readOnlyHint` only
decides whether a call takes a checkpoint, because a hint from the server is
not a guarantee.

**Alternatives:** The `@modelcontextprotocol/sdk` package: reconsider if
Anvil adds resources, prompts or OAuth for remote servers. Starting servers
on first use: faster startup, but the model must see the tools' schemas in
its first request anyway.

### D-025 · Plugins are trusted JavaScript modules with a small API

**Decision:** `plugins` lists modules to `import()` at session start. Each
exports `setup(api)`. The API (version 1) offers `registerTool`, `log`, the
project root, the config, and Anvil's own `defineTool`, `toolError` and
`z`. A plugin cannot replace a built-in or MCP tool. A plugin that fails is
reported and skipped.

**Why:** Plugins run in-process and get the same tool interface as built-in
tools, so approvals, checkpoints and the text protocol work for them
unchanged. Passing zod and the helpers through the API means a plugin is a
single `.mjs` file that works against the single-file binary, where it
could not import `@anvil/core`. The API is small on purpose: every function
in it is a promise not to break.

**Alternatives:** Hooks into the agent loop (before and after each tool
call, on each message): useful, but no eval shows a need yet, and each hook
is a new way to break the loop. Sandboxing plugins in worker threads or
separate processes: a plugin the user installed already runs as the user,
and MCP covers out-of-process tools.

### D-026 · Hosted providers: Anthropic through its SDK, the rest as OpenAI-compatible presets

**Decision:** A third provider type, `anthropic`, speaks the Messages API
through the official `@anthropic-ai/sdk`. OpenAI, OpenRouter, Groq and
DeepSeek are presets of the existing `openai-compatible` type. None of them
is contacted unless chosen. For Claude:

- **Thinking goes back with its turn.** The adapter emits a `replay` event,
  which the agent stores on the assistant message as `replay`: the turn's
  content blocks with their signed thinking, plus a fingerprint of the
  system prompt, tools and earlier messages it was produced from. A turn is
  sent back in that form only while its fingerprint still matches and its
  text and tool calls still match the canonical message. Tool calls Anvil
  added to a final answer (automatic tests, review) are appended to it.
  From the first edited message on (keep-tail compaction, stubbed tool
  results, an interruption note), turns go back in canonical form, without
  thinking. On `api.anthropic.com`,
  `prefix_mismatch_behavior: "drop_block"` covers any edit the fingerprint
  misses. A gateway that rejects a replayed signature gets one retry
  without thinking, and no thinking for the rest of the session.
- **Prompt caching** with top-level `cache_control`, so each step of a
  session re-reads the previous one at the cached price.
- **Profiles:** native tools, `large` tier, adaptive thinking (summarised,
  shown dimmed), `effort = "high"`, 32K output and a 200K window, rather
  than the 1M the models accept.
- **Refusals** raise an error naming the category. On the first-party API,
  supported models get `fallbacks: "default"`, so the API retries a
  declined request on another model by itself.

**Why:** Keeping the reasoning between tool calls makes a turn continue its
plan instead of working it out again. Signatures are bound to the exact
conversation before them, and Anvil does edit its history. Checking the
fingerprint on Anvil's side means an edit never costs a failed request,
and the canonical messages stay the source of truth, so switching models
mid-session still works. The SDK brings typed errors and retries with
backoff for rate limits and overloads, which the local adapters never
needed. A local server has no rate limits and no prompt-cache pricing. The
200K default bounds the cost of a long session; config raises it.

**Alternatives:**

- Stripping all thinking: simpler, but the model re-plans after every tool
  call, which costs output tokens and coherence.
- Always sending thinking and relying on `drop_block` alone: only the
  first-party API supports it. Also, every request after a compaction
  would carry blocks the server throws away.
- Raw HTTP like the local adapters: one less dependency, but Anvil would
  have to reimplement retries, error types and the beta request shapes.
- An OpenAI-compatible endpoint for Claude: it loses thinking, prompt
  caching and the error detail.

### D-027 · The command sandbox is one `docker run --rm` per command

**Decision:** With `sandbox.mode = "docker"`, `run_command` and `run_tests`
start a fresh container for each command:
`docker run --rm --init --network none --cap-drop ALL --user <uid>:<gid>`,
with the project mounted at its own path and `.git` and `.anvil` mounted
read-only on top. The container gets only the non-interactive environment
Anvil always sets, `HOME=/tmp`, and the variables named in `sandbox.env`.
A timeout or abort runs `docker kill <name>`. The session checks the daemon
and pulls the image before it starts, and refuses to start if either
fails. An untrusted project config cannot change `[sandbox]`.

**Why:**

- A per-command container is the simplest thing that can be stopped
  reliably. Killing the `docker` client leaves the container running, and
  with a long-lived container and `docker exec`, finding and killing a
  command's process tree means `pkill` or job control, which slim images
  lack. `docker kill` by name always works.
- The start-up cost, measured at 0.2–0.3 s here, is small next to a model
  step.
- Read-only `.git` and `.anvil` close the two ways a contained command
  could run code outside the container later: a git hook, or
  `core.fsmonitor` in `.git/config`, which Anvil's own git tool would run
  on the host; and a project config that loosens permissions.
- Failing closed matters: someone who turned the sandbox on expects
  commands not to run on the host.

**Alternatives:**

- A long-lived container with `docker exec`: it is faster and keeps
  installed packages, but stopping a command reliably is harder (see
  above). It is in ROADMAP.md as an optimisation.
- OS sandboxes (bubblewrap, `sandbox-exec`, AppContainer): there are three
  different mechanisms with different guarantees, and none of them ships
  the project's toolchain.
- Running the whole agent in a container: it protects the same things, but
  the TUI, the model server connection and the user's config would all
  have to go in too.

### D-028 · Single-file executables with `bun build --compile`, grammars embedded

**Decision:** Release binaries come from `bun build --compile` on the
esbuild bundle. The tree-sitter runtime and grammars are added as embedded
assets under `wasm/`, where `@anvil/index` already looks next to the
running script, so nothing about the code changes. One Linux job
cross-compiles all five targets. The three that standard GitHub runners can
start are smoke-tested (version, repo map, sessions), and the release is
created as a draft.

**Why:** The brief asked for single binaries. Bun's runtime implements what
Anvil uses, including `node:sqlite`, which was the open question. Checked
here: the compiled Linux binary runs the TUI, a headless agent turn with a
sandboxed command, the repo map with embedded grammars, and sessions.
Embedding keeps it to one file (about 110–135 MB, mostly the runtime and
19 MB of grammars) instead of a binary plus a folder that people separate.
A draft release lets a person look before anything is published.

**Alternatives:**

- Node's single executable applications: they need a CommonJS bundle and a
  postject step per platform, and cannot cross-compile.
- Shipping the bundle plus a `wasm/` folder in an archive: it is smaller,
  but breaks when the files get separated, and still needs Node 22.13+.
- Publishing to npm: still planned (D-029 picks the package name).

### D-029 · The name stays "Anvil" for 0.1.0, the collision is documented

**Decision:** Release 0.1.0 as Anvil with the command `anvil`. The README's
install steps say what to do when Foundry's `anvil` is installed too:
install the executable under another name, such as `anvil-ai`. An npm
package, when there is one, is named `anvil-local-ai` after the repository.

**Why:** D-002 left the name open as the brief's placeholder. The owner has
since named the repository Anvil-Local-AI, which settles the product name.
What is left is the command name. Foundry users are a small part of the
audience, the executable is a single file that can be installed under any
name, and every spelling is still derived from `brand.ts`, so a later rename
stays a one-file change plus the docs.

**Alternatives:**

- Rename the command now (for example `anvil-ai`): every user types the
  longer name to avoid a clash that only some of them have.
- Keep the release blocked until a new name is chosen: nobody could install
  a binary in the meantime.
