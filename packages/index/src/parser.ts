import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import TreeSitter from '@vscode/tree-sitter-wasm';

/**
 * Loads the tree-sitter WASM runtime and grammars from
 * @vscode/tree-sitter-wasm (runtime and grammars built together, so their
 * ABI versions always match). In the single-file bundle the .wasm files sit
 * next to anvil.mjs in wasm/; in development they are resolved from
 * node_modules.
 */

export type Tree = InstanceType<typeof TreeSitter.Tree>;
export type SyntaxNode = InstanceType<typeof TreeSitter.Node>;
type Language = InstanceType<typeof TreeSitter.Language>;

export function wasmDir(): string {
  const fromEnv = process.env['ANVIL_WASM_DIR'];
  if (fromEnv) return fromEnv;
  const bundled = join(dirname(fileURLToPath(import.meta.url)), 'wasm');
  if (existsSync(join(bundled, 'tree-sitter.wasm'))) return bundled;
  const require = createRequire(import.meta.url);
  return dirname(require.resolve('@vscode/tree-sitter-wasm/wasm/tree-sitter.wasm'));
}

let runtime: Promise<void> | undefined;
const languages = new Map<string, Promise<Language>>();

async function init(): Promise<void> {
  runtime ??= TreeSitter.Parser.init({ locateFile: (file: string) => join(wasmDir(), file) });
  return runtime;
}

async function loadLanguage(grammar: string): Promise<Language> {
  await init();
  let language = languages.get(grammar);
  if (!language) {
    language = TreeSitter.Language.load(join(wasmDir(), grammar));
    languages.set(grammar, language);
  }
  return language;
}

/** Parse source with a grammar. The caller must call tree.delete() (WASM memory). */
export async function parse(grammar: string, source: string): Promise<Tree | undefined> {
  const language = await loadLanguage(grammar);
  const parser = new TreeSitter.Parser();
  try {
    parser.setLanguage(language);
    return parser.parse(source) ?? undefined;
  } finally {
    parser.delete();
  }
}
