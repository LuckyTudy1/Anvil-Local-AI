import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from '../src/args.js';

test('verbose flag', () => {
  assert.deepEqual(parseArgs(['a.txt', '--verbose']), { files: ['a.txt'], help: false, verbose: true });
  assert.deepEqual(parseArgs(['-v']), { files: [], help: false, verbose: true });
  assert.deepEqual(parseArgs(['b.txt']), { files: ['b.txt'], help: false, verbose: false });
});

test('existing behaviour', () => {
  assert.equal(parseArgs(['-h']).help, true);
  assert.throws(() => parseArgs(['--nope']), /Unknown option --nope/);
});
