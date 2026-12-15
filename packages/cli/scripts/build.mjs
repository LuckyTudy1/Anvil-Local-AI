#!/usr/bin/env node
// Bundles the CLI and every workspace package into one ESM file,
// packages/cli/dist/anvil.mjs, runnable with plain `node`. Third-party
// dependencies are bundled too, so the output has no node_modules at runtime.
// `bun build --compile` (M6) consumes the same entry point.

import { build } from 'esbuild';
import { chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(root, 'dist', 'anvil.mjs');

await build({
  entryPoints: [join(root, 'src', 'bin.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: 'linked',
  legalComments: 'linked',
  // Ink loads react-devtools-core only when DEV=true; it is not a runtime dependency.
  external: ['react-devtools-core'],
  // Bundled CommonJS dependencies call require(); give ESM output a real one.
  banner: {
    js: "import { createRequire as __anvilCreateRequire } from 'node:module';\nconst require = __anvilCreateRequire(import.meta.url);",
  },
  logLevel: 'info',
});
await chmod(outfile, 0o755);
