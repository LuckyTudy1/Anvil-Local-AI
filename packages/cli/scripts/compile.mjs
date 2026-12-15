#!/usr/bin/env node
// Compiles single-file executables with `bun build --compile` (D-028).
//
//   node scripts/compile.mjs            # this machine's platform
//   node scripts/compile.mjs --all      # every release target
//   node scripts/compile.mjs linux-arm64 windows-x64
//
// Each executable holds the Bun runtime, dist/anvil.mjs and the tree-sitter
// grammars (embedded under wasm/, where @anvil/index looks for them), so it
// needs nothing else installed. Bun downloads the runtime for other targets.
// Output: dist/bin/anvil-<target>[.exe]. Set BUN to use a bun outside PATH.

import { execFileSync } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGETS = ['linux-x64', 'linux-arm64', 'darwin-x64', 'darwin-arm64', 'windows-x64'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const host = `${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;
const targets = args.includes('--all') ? TARGETS : args.length > 0 ? args : [host];
for (const target of targets) {
  if (!TARGETS.includes(target)) {
    console.error(`Unknown target ${target}. Targets: ${TARGETS.join(', ')}.`);
    process.exit(1);
  }
}

execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { stdio: 'inherit' });

const wasmDir = join(root, 'dist', 'wasm');
const wasm = (await readdir(wasmDir))
  .filter((f) => f.endsWith('.wasm'))
  .map((f) => join(wasmDir, f));
const outDir = join(root, 'dist', 'bin');
await mkdir(outDir, { recursive: true });
const bun = process.env.BUN ?? 'bun';

for (const target of targets) {
  const outfile = join(outDir, `anvil-${target}${target.startsWith('windows') ? '.exe' : ''}`);
  execFileSync(
    bun,
    [
      'build',
      '--compile',
      '--minify',
      `--target=bun-${target}`,
      '--asset-naming=wasm/[name].[ext]',
      join(root, 'dist', 'anvil.mjs'),
      ...wasm,
      '--outfile',
      outfile,
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  );
}
