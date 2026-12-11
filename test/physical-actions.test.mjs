import test from 'node:test';
import assert from 'node:assert/strict';
import { isProfileNavigationAction, shouldRunPhysicalActionOnEdge } from '../device/physical-actions.js';

test('ordinary physical actions default to key press', () => {
  assert.equal(shouldRunPhysicalActionOnEdge('system.open', {}, 'press'), true);
  assert.equal(shouldRunPhysicalActionOnEdge('system.open', {}, 'release'), false);
});

test('release configuration moves the action from press to release', () => {
  const config = { triggerEdge: 'release' };
  assert.equal(shouldRunPhysicalActionOnEdge('system.hotkey', config, 'press'), false);
  assert.equal(shouldRunPhysicalActionOnEdge('system.hotkey', config, 'release'), true);
});

test('profile navigation remains press-only', () => {
  assert.equal(isProfileNavigationAction('profile.folder'), true);
  assert.equal(shouldRunPhysicalActionOnEdge('profile.folder', { triggerEdge: 'release' }, 'press'), true);
  assert.equal(shouldRunPhysicalActionOnEdge('profile.folder', { triggerEdge: 'release' }, 'release'), false);
});

test('unknown actions and invalid edges never run physically', () => {
  assert.equal(shouldRunPhysicalActionOnEdge('system.metric', {}, 'press'), false);
  assert.equal(shouldRunPhysicalActionOnEdge('system.open', {}, 'keyup'), false);
});
