import { describe, expect, it } from 'vitest';
import { extractSymbols, languageFor, type SymbolDef } from '../src/index.js';

async function defsOf(path: string, source: string): Promise<string[]> {
  const spec = languageFor(path);
  if (!spec) throw new Error(`no language for ${path}`);
  const { defs } = await extractSymbols(source, spec);
  return defs.map(
    (d: SymbolDef) => `${d.kind} ${d.container ? `${d.container}.` : ''}${d.name}:${d.line}`,
  );
}

describe('extractSymbols', () => {
  it('TypeScript: functions, classes, methods, types and module-level arrow functions', async () => {
    const source = [
      'export function median(v: number[]): number {',
      '  const local = () => 1;',
      '  return mean(v);',
      '}',
      'export class Store<T> {',
      '  get(key: string): T | undefined { return undefined; }',
      '}',
      'interface Props { name: string }',
      'type Id = string;',
      'enum Color { Red }',
      'export const handler = async (req: Request) => fetch(req);',
      'const notAFunction = 3;',
    ].join('\n');
    expect(await defsOf('a.ts', source)).toEqual([
      'function median:1',
      'class Store:5',
      'method Store.get:6',
      'interface Props:8',
      'type Id:9',
      'enum Color:10',
      'function handler:11',
    ]);
    const { refs } = await extractSymbols(source, languageFor('a.ts')!);
    expect(refs.get('mean')).toBe(1);
    expect(refs.has('median')).toBe(false); // the definition itself is not a reference
  });

  it('TSX and JavaScript', async () => {
    expect(await defsOf('App.tsx', 'export function App() {\n  return <div />;\n}\n')).toEqual([
      'function App:1',
    ]);
    expect(
      await defsOf('a.js', 'class A {\n  run() {}\n}\nmodule.exports = function named() {};\n'),
    ).toEqual(['class A:1', 'method A.run:2']);
  });

  it('Python', async () => {
    const source =
      'import os\n\nclass Repo:\n    def load(self, path):\n        return os.path\n\n@cache\ndef helper():\n    pass\n';
    expect(await defsOf('m.py', source)).toEqual([
      'class Repo:3',
      'method Repo.load:4',
      'function helper:8',
    ]);
  });

  it('Go', async () => {
    const source =
      'package main\n\ntype Server struct{}\n\nfunc (s *Server) Serve() error { return nil }\n\nfunc main() {}\n';
    expect(await defsOf('main.go', source)).toEqual([
      'type Server:3',
      'method Serve:5',
      'function main:7',
    ]);
  });

  it('Rust', async () => {
    const source =
      'pub struct Point { x: i32 }\nimpl Point {\n    pub fn new() -> Self { Point { x: 0 } }\n}\ntrait Shape {}\nfn main() {}\n';
    expect(await defsOf('lib.rs', source)).toEqual([
      'struct Point:1',
      'method Point.new:3',
      'trait Shape:5',
      'function main:6',
    ]);
  });

  it('Java, C#, C++, Ruby and PHP', async () => {
    expect(await defsOf('A.java', 'class A {\n  void run() {}\n}\n')).toEqual([
      'class A:1',
      'method A.run:2',
    ]);
    expect(await defsOf('A.cs', 'class A {\n  void Run() {}\n}\n')).toEqual([
      'class A:1',
      'method A.Run:2',
    ]);
    expect(await defsOf('a.cpp', 'class A {};\nint add(int a, int b) { return a + b; }\n')).toEqual(
      ['class A:1', 'function add:2'],
    );
    expect(await defsOf('a.rb', 'module M\n  class A\n    def run\n    end\n  end\nend\n')).toEqual(
      ['module M:1', 'class A:2', 'method A.run:3'],
    );
    expect(
      await defsOf('a.php', '<?php\nclass A {\n  function run() {}\n}\nfunction f() {}\n'),
    ).toEqual(['class A:2', 'method A.run:3', 'function f:5']);
  });

  it('GDScript through the regex fallback', async () => {
    const source =
      'extends CharacterBody2D\nclass_name Player\nsignal died\n\nfunc _physics_process(delta):\n\tmove_and_slide()\n';
    expect(await defsOf('player.gd', source)).toEqual([
      'class Player:2',
      'function died:3',
      'function _physics_process:5',
    ]);
  });

  it('ignores unknown files', () => {
    expect(languageFor('README.md')).toBeUndefined();
    expect(languageFor('Makefile')).toBeUndefined();
  });
});
