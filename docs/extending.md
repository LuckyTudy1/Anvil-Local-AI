# Extending Anvil

There are three ways to give Anvil new abilities without changing its code.
They run in increasing order of trust:

| Way                 | What it is                                                    | Trust needed                        |
| ------------------- | ------------------------------------------------------------- | ----------------------------------- |
| [Skills](#skills)   | Markdown instructions for a particular job                    | None: they are text the model reads |
| [MCP servers](#mcp) | Tools served by another program, over stdio or HTTP           | You start the program or the server |
| [Plugins](#plugins) | JavaScript modules that register tools inside Anvil's process | Full: a plugin runs as you          |

Each tool from an MCP server or a plugin goes through the same permission
policy, approvals and checkpoints as a built-in tool.

## Skills

A skill is a folder holding a `SKILL.md`:

```
.anvil/skills/release/SKILL.md      # this project only
~/.anvil/skills/release/SKILL.md    # every project
```

```markdown
---
name: release
description: Cut a release: bump the version, update CHANGELOG.md, tag.
---

1. Run `pnpm test` and stop if anything fails.
2. Bump `version` in package.json (patch unless told otherwise).
3. Add a CHANGELOG.md section with today's date and the merged PRs.
4. Commit as "release: vX.Y.Z" and tag `vX.Y.Z`. Do not push.
```

The system prompt lists each skill's name and one-line description. When a
task matches, the model calls the `skill` tool to load the full text, so
twenty skills cost twenty lines of context until one is needed. A skill can
ship extra files (templates, checklists) in its folder. The model reads them
with `skill` and a `file` argument, which cannot leave the skill's folder.

- The name must be lowercase letters, digits, `-` and `_`. Without a `name`
  field, the folder name is used.
- A project skill replaces a personal skill with the same name.
- `/skills` in the TUI lists what loaded, and any SKILL.md that was skipped
  (no description, a bad name) is reported at startup.

Write a skill the way you would brief a new colleague: the steps, the
commands, and the one mistake people make. Keep it short. The model reads
every word, and a 7B model follows five clear steps better than fifty.

## MCP

Anvil is a [Model Context Protocol](https://modelcontextprotocol.io) client.
Add servers to your global config, `~/.anvil/config.toml`:

```toml
# A local server Anvil starts and talks to over stdin/stdout.
[mcp.servers.github]
command = "npx"
args = ["-y", "@modelcontextprotocol/server-github"]
env = { GITHUB_TOKEN = "${GITHUB_TOKEN}" }   # ${NAME} is read from your environment

# A remote server over Streamable HTTP.
[mcp.servers.docs]
url = "https://mcp.example.com/mcp"
headers = { Authorization = "Bearer ${DOCS_TOKEN}" }
timeout = 30          # seconds per call; default 60
```

At startup Anvil starts each enabled server, lists its tools and offers them
to the model as `<server>_<tool>` (for example `github_create_issue`). A
server that fails to start is reported and skipped; the session still starts.
`/mcp` shows each server's status and tools.

- **Approvals.** MCP tools are network tools, so each call asks first and
  shows the arguments. "Always" covers that one tool on that one server. To
  stop asking for a tool, set
  `permissions.tools.github_create_issue = "allow"`.
- **Plan mode** does not offer MCP tools.
- **Secrets.** Put `${NAME}` in `env` and `headers` rather than the secret
  itself. Anvil expands it from its own environment when it starts the server.
- **Small models.** Every tool costs context in every request. A server with
  forty tools can crowd out the code on a 7B model. Set `enabled = false` on
  servers you are not using, or run a server that exposes fewer tools.

Anvil implements the client side of protocol version `2025-06-18`: tools
(listing with pagination, calling, cancellation), `ping`, stdio and
Streamable HTTP (JSON or SSE responses, session ids). Resources, prompts
and sampling are not supported yet.

A project's `.anvil/config.toml` can add MCP servers only after you run
`anvil trust` in it. Until then they are ignored with a warning, because a
cloned repository must not be able to start programs on your machine.

## Plugins

A plugin is a JavaScript module that registers tools. List plugins in
`~/.anvil/config.toml`:

```toml
plugins = [
  "~/anvil-plugins/word-count.mjs",   # a file
  "./plugins/jira.mjs",               # relative to ~/.anvil
  "anvil-plugin-sentry",              # a package, from the project's node_modules or ~/.anvil's
]
```

A plugin exports a setup function, or `{ name, setup }`, as its default
export. Setup receives an API that includes zod and the tool helpers, so a
plugin is one file with no dependencies:

```js
// ~/anvil-plugins/word-count.mjs
import { readFile } from 'node:fs/promises';

export default {
  name: 'word-count',
  setup(api) {
    api.registerTool(
      api.defineTool({
        name: 'word_count',
        description: 'Count the words in a text file. Use it to check the length of docs.',
        input: api.z.object({
          path: api.z.string().describe('File path relative to the project root'),
        }),
        kind: 'read',
        tier: 'core',
        example: { path: 'README.md' },
        async prepare(input, ctx) {
          const abs = await ctx.sandbox.resolve(input.path, 'read');
          const text = await readFile(abs, 'utf8').catch(() => undefined);
          if (text === undefined) return api.toolError(`${input.path} does not exist.`);
          return { content: `${input.path}: ${text.split(/\s+/).filter(Boolean).length} words` };
        },
      }),
    );
  },
};
```

| API                  | Use                                                                    |
| -------------------- | ---------------------------------------------------------------------- |
| `registerTool(tool)` | Add a tool. Throws if the tool is malformed or its name is taken.      |
| `defineTool`, `z`    | Build the tool. See [Writing tools](writing-tools.md) for every field. |
| `toolError(message)` | A failed result for the model.                                         |
| `log(message)`       | A line shown to the user at startup.                                   |
| `root`, `config`     | The project root and the merged config, read-only.                     |
| `version`            | The API version, `1`. It changes only on breaking changes.             |

A plugin that fails to load or throws in setup is reported and skipped; the
session still starts, without any of that plugin's tools. A plugin cannot
replace a built-in tool, an MCP tool or another plugin's tool.

A plugin runs inside Anvil with your permissions, like any program you
install. Its tools still go through approvals, but the module itself can do
anything when it loads. Only list plugins you would run yourself. As with
MCP servers, a project's config can load plugins only once the project is
trusted.
