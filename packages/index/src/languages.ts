/**
 * Per-language knowledge for symbol extraction: which grammar parses a file,
 * which syntax nodes are definitions, and which node types are identifiers.
 *
 * Definitions are found by node type rather than tag queries: node types are
 * stable across grammar versions, and a wrong type simply finds nothing,
 * where a wrong query throws.
 */

export type SymbolKind =
  | 'function'
  | 'method'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'struct'
  | 'trait'
  | 'module'
  | 'constant';

export interface LanguageSpec {
  id: string;
  /** Grammar file in @vscode/tree-sitter-wasm, or undefined for the regex fallback. */
  grammar?: string;
  definitions: Record<string, SymbolKind>;
  /** Node types whose definitions turn nested functions into methods. */
  containers: string[];
  identifiers: string[];
}

const JS_DEFINITIONS: Record<string, SymbolKind> = {
  function_declaration: 'function',
  generator_function_declaration: 'function',
  class_declaration: 'class',
  abstract_class_declaration: 'class',
  method_definition: 'method',
  interface_declaration: 'interface',
  type_alias_declaration: 'type',
  enum_declaration: 'enum',
  // `const f = () => …` at the top level; filtered in extract.ts.
  variable_declarator: 'function',
};
const JS_IDENTIFIERS = [
  'identifier',
  'type_identifier',
  'property_identifier',
  'shorthand_property_identifier',
];

const typescript: LanguageSpec = {
  id: 'typescript',
  grammar: 'tree-sitter-typescript.wasm',
  definitions: JS_DEFINITIONS,
  containers: ['class_declaration', 'abstract_class_declaration', 'interface_declaration'],
  identifiers: JS_IDENTIFIERS,
};

export const LANGUAGES: Record<string, LanguageSpec> = {
  typescript,
  tsx: { ...typescript, id: 'tsx', grammar: 'tree-sitter-tsx.wasm' },
  javascript: {
    ...typescript,
    id: 'javascript',
    grammar: 'tree-sitter-javascript.wasm',
    containers: ['class_declaration'],
  },
  python: {
    id: 'python',
    grammar: 'tree-sitter-python.wasm',
    definitions: { function_definition: 'function', class_definition: 'class' },
    containers: ['class_definition'],
    identifiers: ['identifier'],
  },
  go: {
    id: 'go',
    grammar: 'tree-sitter-go.wasm',
    definitions: {
      function_declaration: 'function',
      method_declaration: 'method',
      type_spec: 'type',
    },
    containers: [],
    identifiers: ['identifier', 'type_identifier', 'field_identifier'],
  },
  rust: {
    id: 'rust',
    grammar: 'tree-sitter-rust.wasm',
    definitions: {
      function_item: 'function',
      struct_item: 'struct',
      enum_item: 'enum',
      trait_item: 'trait',
      type_item: 'type',
      mod_item: 'module',
      macro_definition: 'function',
      const_item: 'constant',
      static_item: 'constant',
    },
    containers: ['impl_item', 'trait_item'],
    identifiers: ['identifier', 'type_identifier', 'field_identifier'],
  },
  java: {
    id: 'java',
    grammar: 'tree-sitter-java.wasm',
    definitions: {
      class_declaration: 'class',
      interface_declaration: 'interface',
      enum_declaration: 'enum',
      record_declaration: 'class',
      method_declaration: 'method',
      constructor_declaration: 'method',
    },
    containers: [],
    identifiers: ['identifier', 'type_identifier'],
  },
  csharp: {
    id: 'csharp',
    grammar: 'tree-sitter-c-sharp.wasm',
    definitions: {
      class_declaration: 'class',
      interface_declaration: 'interface',
      struct_declaration: 'struct',
      enum_declaration: 'enum',
      record_declaration: 'class',
      method_declaration: 'method',
      constructor_declaration: 'method',
    },
    containers: [],
    identifiers: ['identifier'],
  },
  cpp: {
    id: 'cpp',
    grammar: 'tree-sitter-cpp.wasm',
    definitions: {
      function_definition: 'function',
      class_specifier: 'class',
      struct_specifier: 'struct',
      enum_specifier: 'enum',
      namespace_definition: 'module',
    },
    containers: ['class_specifier', 'struct_specifier'],
    identifiers: ['identifier', 'type_identifier', 'field_identifier'],
  },
  ruby: {
    id: 'ruby',
    grammar: 'tree-sitter-ruby.wasm',
    definitions: {
      method: 'function',
      singleton_method: 'method',
      class: 'class',
      module: 'module',
    },
    containers: ['class', 'module'],
    identifiers: ['identifier', 'constant'],
  },
  php: {
    id: 'php',
    grammar: 'tree-sitter-php.wasm',
    definitions: {
      function_definition: 'function',
      method_declaration: 'method',
      class_declaration: 'class',
      interface_declaration: 'interface',
      trait_declaration: 'trait',
      enum_declaration: 'enum',
    },
    containers: [],
    identifiers: ['name'],
  },
  // No bundled grammar: regex extraction (extract.ts).
  gdscript: { id: 'gdscript', definitions: {}, containers: [], identifiers: [] },
  lua: { id: 'lua', definitions: {}, containers: [], identifiers: [] },
};

const EXTENSIONS: Record<string, string> = {
  '.ts': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.tsx': 'tsx',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.java': 'java',
  '.cs': 'csharp',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.cxx': 'cpp',
  '.hpp': 'cpp',
  '.hh': 'cpp',
  '.h': 'cpp',
  '.c': 'cpp',
  '.rb': 'ruby',
  '.php': 'php',
  '.gd': 'gdscript',
  '.lua': 'lua',
};

export function languageFor(path: string): LanguageSpec | undefined {
  const dot = path.lastIndexOf('.');
  if (dot === -1) return undefined;
  const id = EXTENSIONS[path.slice(dot).toLowerCase()];
  return id ? LANGUAGES[id] : undefined;
}
