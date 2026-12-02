import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameTask } from '../src/lib/dom.js';

test('coalesce frame redraws and dispose pending work on abort', () => {
  const oldRequest = globalThis.requestAnimationFrame;
  const oldCancel = globalThis.cancelAnimationFrame;
  let next = 0;
  const queue = new Map();
  globalThis.requestAnimationFrame = callback => { queue.set(++next, callback); return next; };
  globalThis.cancelAnimationFrame = id => queue.delete(id);
  const flush = () => { const tasks = [...queue.values()]; queue.clear(); tasks.forEach(fn => fn()); };
  try {
    const root = { isConnected: true };
    const controller = new AbortController();
    let count = 0;
    const schedule = frameTask(root, () => count++, controller.signal);
    for (let i = 0; i < 100; i++) schedule();
    assert.equal(queue.size, 1);
    flush();
    assert.equal(count, 1);
    schedule(); controller.abort(); flush();
    assert.equal(count, 1);
    schedule(); assert.equal(queue.size, 0);
    const detached = frameTask(root, () => count++);
    detached(); root.isConnected = false; flush();
    assert.equal(count, 1);
  } finally {
    globalThis.requestAnimationFrame = oldRequest;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});
