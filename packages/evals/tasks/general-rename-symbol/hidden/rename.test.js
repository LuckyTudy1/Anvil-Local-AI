import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { getUser } from '../src/users.js';
import { greeting } from '../src/report.js';
import { handleGetUser } from '../src/api.js';

test('getUser works and callers still work', () => {
  assert.equal(getUser(1).name, 'Ada');
  assert.equal(greeting(2), 'Hello, Linus!');
  assert.equal(handleGetUser('3').status, 404);
});

test('the old name is gone', () => {
  for (const file of readdirSync('src')) {
    assert.ok(!readFileSync(`src/${file}`, 'utf8').includes('getUsr'), `${file} still mentions getUsr`);
  }
});
