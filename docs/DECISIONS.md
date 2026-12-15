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
`PATH` will bite users. This is flagged as a pre-release blocker in ROADMAP.md.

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
