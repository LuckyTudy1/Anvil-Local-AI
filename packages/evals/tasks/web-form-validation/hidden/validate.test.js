import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSignup } from '../src/validate.js';

const valid = { email: 'ada@example.com', password: 'secret123', confirm: 'secret123' };
const keys = (form) => Object.keys(validateSignup(form)).sort();

test('a valid form has no errors', () => {
  assert.deepEqual(validateSignup(valid), {});
  assert.deepEqual(validateSignup({ ...valid, age: 30 }), {});
});

test('email', () => {
  assert.deepEqual(keys({ ...valid, email: 'ada.example.com' }), ['email']);
  assert.deepEqual(keys({ ...valid, email: 'ada@example' }), ['email']);
});

test('password and confirm', () => {
  assert.deepEqual(keys({ ...valid, password: 'short1', confirm: 'short1' }), ['password']);
  assert.deepEqual(keys({ ...valid, password: 'nodigitshere', confirm: 'nodigitshere' }), ['password']);
  assert.deepEqual(keys({ ...valid, confirm: 'secret124' }), ['confirm']);
});

test('age', () => {
  assert.deepEqual(keys({ ...valid, age: 12 }), ['age']);
  assert.deepEqual(keys({ ...valid, age: 121 }), ['age']);
  assert.deepEqual(keys({ ...valid, age: 20.5 }), ['age']);
  assert.deepEqual(keys({ ...valid, age: 13 }), []);
});
