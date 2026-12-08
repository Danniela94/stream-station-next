import assert from 'node:assert/strict';
import test from 'node:test';
import { createSerialQueue } from '../server/serial-queue.js';

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test('keeps a page image batch atomic ahead of later metric images', async () => {
  const queue = createSerialQueue();
  const firstWrite = deferred();
  const writes = [];
  const pageBatch = queue.enqueue(async () => {
    writes.push('page:1');
    await firstWrite.promise;
    writes.push('page:2');
    writes.push('page:3');
  });
  const metrics = queue.enqueue(async () => writes.push('metrics'));

  await Promise.resolve();
  assert.deepEqual(writes, ['page:1']);
  firstWrite.resolve();
  await Promise.all([pageBatch, metrics]);
  assert.deepEqual(writes, ['page:1', 'page:2', 'page:3', 'metrics']);
});

test('continues processing after a failed HID batch', async () => {
  const queue = createSerialQueue();
  const writes = [];
  const failed = queue.enqueue(async () => {
    writes.push('failed:start');
    throw new Error('simulated_hid_failure');
  });
  const next = queue.enqueue(async () => writes.push('next:completed'));

  await assert.rejects(failed, /simulated_hid_failure/);
  await next;
  assert.deepEqual(writes, ['failed:start', 'next:completed']);
});
