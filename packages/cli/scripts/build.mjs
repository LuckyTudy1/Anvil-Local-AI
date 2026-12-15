#!/usr/bin/env node
// Bundles the CLI and every workspace package into one ESM file,
// packages/cli/dist/anvil.mjs, runnable with plain `node`. Third-party
// dependencies are bundled too, so the output has no node_modules at runtime.
// `bun build --compile` (M6) consumes the same entry point.

import { build } from 'esbuild';
import { chmod, copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Ink loads react-devtools-core only when DEV=true and the package is
 * installed. Marking it external would leave a top-level import in the single
 * bundle that fails at startup, so it is replaced with an empty module.
 */
const stubDevtools = {
  name: 'stub-react-devtools',
  setup(b) {
    b.onResolve({ filter: /^react-devtools-core$/ }, () => ({
      path: 'react-devtools-core',
      namespace: 'stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export default {};',
      loader: 'js',
    }));
  },
};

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
  plugins: [stubDevtools],
  // Bundled CommonJS dependencies call require() and read __filename (the
  // tree-sitter runtime fails to start without it); give ESM output both.
  banner: {
    js: [
      "import { createRequire as __anvilCreateRequire } from 'node:module';",
      "import { fileURLToPath as __anvilFileURLToPath } from 'node:url';",
      'const require = __anvilCreateRequire(import.meta.url);',
      'const __filename = __anvilFileURLToPath(import.meta.url);',
      "const __dirname = __filename.replace(/[\\\\/][^\\\\/]*$/, '');",
    ].join('\n'),
  },
  logLevel: 'info',
});
await chmod(outfile, 0o755);

// The code index loads tree-sitter's runtime and grammars as .wasm files at
// run time; @anvil/index looks for them in wasm/ next to anvil.mjs. Grammars
// for languages Anvil does not index (bash, css, ini, ...) are left out.
const UNUSED_GRAMMARS = /tree-sitter-(bash|css|ini|powershell|regex)\.wasm$/;
const require = createRequire(join(root, '..', 'index', 'package.json'));
const wasmSource = dirname(require.resolve('@vscode/tree-sitter-wasm/wasm/tree-sitter.wasm'));
const wasmOut = join(root, 'dist', 'wasm');
await rm(wasmOut, { recursive: true, force: true });
await mkdir(wasmOut, { recursive: true });
let copied = 0;
for (const file of await readdir(wasmSource)) {
  if (!file.endsWith('.wasm') || UNUSED_GRAMMARS.test(file)) continue;
  await copyFile(join(wasmSource, file), join(wasmOut, file));
  copied++;
}
await copyFile(join(wasmSource, '..', 'LICENSE'), join(wasmOut, 'LICENSE'));
console.log(`  dist/wasm: ${copied} tree-sitter files`);
