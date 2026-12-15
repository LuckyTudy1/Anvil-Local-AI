import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';

test('defaults', () => {
  assert.deepEqual(loadConfig({}), { port: 3000, debug: false, logLevel: 'info' });
});

test('log level', () => {
  assert.equal(loadConfig({ LOG_LEVEL: 'warn' }).logLevel, 'warn');
  assert.equal(loadConfig({ LOG_LEVEL: 'DEBUG' }).logLevel, 'debug');
  assert.throws(() => loadConfig({ LOG_LEVEL: 'verbose' }), /LOG_LEVEL/);
});

test('existing options', () => {
  assert.equal(loadConfig({ PORT: '8080', DEBUG: '1' }).port, 8080);
  assert.throws(() => loadConfig({ PORT: 'abc' }), /PORT/);
});
