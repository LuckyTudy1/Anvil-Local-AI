---
id: init
version: 1
---
Create a file named {{file}} in the project root. Coding agents read it at the start of every session, so it should tell a new contributor what they need to work on this project without guessing.

First, explore: list the root folder, read the README and the package or build files (for example package.json, pyproject.toml, Cargo.toml, go.mod, Makefile, project.godot), and look at a few source and test files.

Then write {{file}} with these sections, and only facts you have seen in the files:
- Overview: one or two sentences on what the project is.
- Commands: the exact commands to install dependencies, build, run, test (all tests and a single test), lint and format.
- Layout: the important folders and what lives in each.
- Conventions: code style, naming, patterns and libraries the code consistently uses.
- Gotchas: anything surprising, such as generated files not to edit, or required environment variables (names only, never values).

Keep it short: under 60 lines, using bullet points. Do not invent commands; if something is unclear, leave it out.{{existing}}
