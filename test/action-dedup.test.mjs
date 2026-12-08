import assert from 'node:assert/strict';
import test from 'node:test';
import { containsOpenTarget, createOpenActionDeduplicator } from '../server/action-dedup.js';

test('coalesces concurrent identical app launches and suppresses immediate repeats', async () => {
  const runOnce = createOpenActionDeduplicator(40);
  const config = { target: 'C:\\Windows\\notepad.exe' };
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const runAction = async () => { calls += 1; await gate; };

  const requests = Array.from({ length: 20 }, () => runOnce('system.open', config, runAction));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  release();
  await Promise.all(requests);
  await runOnce('system.open', config, runAction);
  assert.equal(calls, 1);

  await new Promise((resolve) => setTimeout(resolve, 60));
  await runOnce('system.open', config, runAction);
  assert.equal(calls, 2);
});

test('coalesces failed opens but permits a retry after the guard expires', async () => {
  const runOnce = createOpenActionDeduplicator(30);
  let calls = 0;
  const runAction = async () => { calls += 1; throw new Error('launch_failed'); };

  const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => runOnce('system.open', { target: 'bad.exe' }, runAction)));
  assert.equal(calls, 1);
  assert.ok(attempts.every((attempt) => attempt.status === 'rejected' && attempt.reason.message === 'launch_failed'));

  await new Promise((resolve) => setTimeout(resolve, 50));
  await assert.rejects(runOnce('system.open', { target: 'bad.exe' }, runAction), /launch_failed/);
  assert.equal(calls, 2);
});

test('detects app launches inside multi-action steps', () => {
  assert.equal(containsOpenTarget('system.open', {}), true);
  assert.equal(containsOpenTarget('multi.action', { steps: [{ actionId: 'system.open' }] }), true);
  assert.equal(containsOpenTarget('multi.action', { steps: [{ actionId: 'media.playPause' }] }), false);
  assert.equal(containsOpenTarget('system.hotkey', {}), false);
});
