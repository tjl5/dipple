import test from 'node:test';
import assert from 'node:assert/strict';
import { PromptPicker, PROMPTS, TOUCH_PROMPTS } from '../site/src/intro.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('never the same prompt twice running, and all of them turn up', () => {
  const p = new PromptPicker(PROMPTS), seen = new Set();
  let last = null;
  for (let i = 0; i < 500; i++) { const x = p.next(); assert.notEqual(x, last); seen.add(x); last = x; }
  assert.equal(seen.size, PROMPTS.length);
});

test('each visit starts with a different prompt from the last visit', () => {
  const storage = memory();
  let last = null;
  for (let i = 0; i < 200; i++) { const first = new PromptPicker(PROMPTS, { storage }).next(); assert.notEqual(first, last); last = first; }
});

test('works when storage is blocked', () => {
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.ok(PROMPTS.includes(new PromptPicker(PROMPTS, { storage }).next()));
});

test('touch prompts never mention keys', () => {
  assert.equal(TOUCH_PROMPTS.length, PROMPTS.length);
  for (const p of TOUCH_PROMPTS) assert.doesNotMatch(p, /\bkeys?\b/i);
});
