import type { LanguageSpec, SymbolKind } from './languages.js';
import { parse, type SyntaxNode } from './parser.js';

export interface SymbolDef {
  name: string;
  kind: SymbolKind;
  /** 1-based line of the definition. */
  line: number;
  /** The source line where the definition starts, trimmed, at most 120 chars. */
  signature: string;
  /** Enclosing class or similar, for methods. */
  container?: string;
}

export interface FileSymbols {
  defs: SymbolDef[];
  /** Identifier name → number of references in the file (definitions excluded). */
  refs: Map<string, number>;
}

const FUNCTION_VALUES = new Set([
  'arrow_function',
  'function_expression',
  'function',
  'generator_function',
  'class',
]);

function signatureOf(lines: string[], row: number): string {
  const line = (lines[row] ?? '').trim();
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
}

/** C/C++ bury the function name inside nested declarators. */
function declaratorName(node: SyntaxNode): SyntaxNode | null {
  let current: SyntaxNode | null = node.childForFieldName('declarator');
  while (current) {
    if (
      current.type === 'identifier' ||
      current.type === 'field_identifier' ||
      current.type === 'qualified_identifier' ||
      current.type === 'destructor_name' ||
      current.type === 'operator_name'
    ) {
      return current;
    }
    current = current.childForFieldName('declarator');
  }
  return null;
}

function nameNode(node: SyntaxNode): SyntaxNode | null {
  if (node.type === 'function_definition' && !node.childForFieldName('name'))
    return declaratorName(node);
  return node.childForFieldName('name');
}

/** Only `const f = () => …` (or a class/function value) at module level counts. */
function isModuleLevelFunctionValue(node: SyntaxNode): boolean {
  const value = node.childForFieldName('value');
  if (!value || !FUNCTION_VALUES.has(value.type)) return false;
  const declaration = node.parent;
  const scope = declaration?.parent;
  return scope?.type === 'program' || scope?.type === 'export_statement';
}

function extractTree(root: SyntaxNode, spec: LanguageSpec, source: string): FileSymbols {
  const lines = source.split('\n');
  const defs: SymbolDef[] = [];
  const refs = new Map<string, number>();
  const definitionNameIds = new Set<number>();
  const identifiers = new Set(spec.identifiers);
  const containers = new Set(spec.containers);

  const visit = (node: SyntaxNode, container: string | undefined): void => {
    let nextContainer = container;
    const kind = spec.definitions[node.type];
    if (kind && (node.type !== 'variable_declarator' || isModuleLevelFunctionValue(node))) {
      const name = nameNode(node);
      if (name) {
        definitionNameIds.add(name.id);
        const isFunction = kind === 'function' || kind === 'method';
        defs.push({
          name: name.text,
          kind: isFunction && container ? 'method' : kind,
          line: node.startPosition.row + 1,
          signature: signatureOf(lines, node.startPosition.row),
          ...(container && isFunction ? { container } : {}),
        });
        if (
          containers.has(node.type) ||
          kind === 'class' ||
          kind === 'struct' ||
          kind === 'trait'
        ) {
          nextContainer = name.text;
        }
      }
    } else if (containers.has(node.type)) {
      // e.g. Rust `impl Point { … }`: methods belong to the implemented type.
      const type = node.childForFieldName('type') ?? node.childForFieldName('name');
      if (type) nextContainer = type.text;
    }
    if (node.childCount === 0 || identifiers.has(node.type)) {
      if (identifiers.has(node.type) && !definitionNameIds.has(node.id)) {
        const text = node.text;
        if (text.length > 1) refs.set(text, (refs.get(text) ?? 0) + 1);
      }
      if (node.childCount === 0) return;
    }
    for (const child of node.namedChildren) if (child) visit(child, nextContainer);
  };
  visit(root, undefined);
  return { defs, refs };
}

// --- Regex fallback for languages without a bundled grammar ---

const REGEX_DEFINITIONS: Array<[RegExp, SymbolKind]> = [
  [/^\s*(?:static\s+)?func\s+([A-Za-z_]\w*)/, 'function'], // GDScript
  [/^\s*class_name\s+([A-Za-z_]\w*)/, 'class'], // GDScript
  [/^\s*class\s+([A-Za-z_]\w*)/, 'class'],
  [/^\s*signal\s+([A-Za-z_]\w*)/, 'function'], // GDScript
  [/^\s*(?:local\s+)?function\s+([A-Za-z_][\w.:]*)/, 'function'], // Lua
];
const WORD = /[A-Za-z_]\w+/g;

export function extractWithRegex(source: string): FileSymbols {
  const defs: SymbolDef[] = [];
  const refs = new Map<string, number>();
  source.split('\n').forEach((line, i) => {
    let defined: string | undefined;
    for (const [pattern, kind] of REGEX_DEFINITIONS) {
      const name = pattern.exec(line)?.[1];
      if (name) {
        defs.push({ name, kind, line: i + 1, signature: signatureOf([line], 0) });
        defined = name;
        break;
      }
    }
    const code = line.replace(/#.*$|--.*$/, '');
    for (const word of code.match(WORD) ?? []) {
      if (word === defined) continue;
      refs.set(word, (refs.get(word) ?? 0) + 1);
    }
  });
  return { defs, refs };
}

export async function extractSymbols(source: string, spec: LanguageSpec): Promise<FileSymbols> {
  if (!spec.grammar) return extractWithRegex(source);
  const tree = await parse(spec.grammar, source);
  if (!tree) return { defs: [], refs: new Map() };
  try {
    return extractTree(tree.rootNode, spec, source);
  } finally {
    tree.delete();
  }
}
