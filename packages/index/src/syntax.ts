import type { SyntaxProblem } from '@anvil/core';
import { languageFor } from './languages.js';
import { parse, type SyntaxNode } from './parser.js';

/**
 * The first syntax error in a file, found with tree-sitter (DESIGN.md §7).
 * Edit tools use it to tell the model at once that an edit broke the file,
 * instead of leaving it to discover a SyntaxError from a test run.
 * Languages without a grammar (GDScript, Lua) are not checked.
 */
export async function checkSyntax(
  path: string,
  content: string,
): Promise<SyntaxProblem | undefined> {
  const spec = languageFor(path);
  if (!spec?.grammar) return undefined;
  const tree = await parse(spec.grammar, content);
  if (!tree) return undefined;
  try {
    if (!tree.rootNode.hasError) return undefined;
    const node = firstError(tree.rootNode);
    if (!node) return undefined;
    const row = node.startPosition.row;
    const text = (content.split('\n')[row] ?? '').trim();
    return { line: row + 1, text: text.length > 160 ? `${text.slice(0, 160)}…` : text };
  } finally {
    tree.delete();
  }
}

function firstError(node: SyntaxNode): SyntaxNode | undefined {
  if (node.isError || node.isMissing) return node;
  for (const child of node.children) {
    if (child && (child.hasError || child.isMissing)) {
      const found = firstError(child);
      if (found) return found;
    }
  }
  return node.hasError ? node : undefined;
}
