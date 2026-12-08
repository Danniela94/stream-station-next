import assert from 'node:assert/strict';
import test from 'node:test';
import { markNativeHostUnavailable } from '../ui/native-device-state.js';

function createConnectedState() {
  return {
    hidDevice: { native: true },
    deviceIdentity: { vendorId: 0x0200, productId: 0x1000 },
    deviceError: '',
    deviceErrorCode: '',
    physicalImageCache: new Map([[1, 'old-image']]),
    physicalKeysDown: new Set([3]),
    hidReportCount: 4,
    hidReports: [{ decoded: { physicalKey: 3, pressed: true } }],
  };
}

test('marks a lost host disconnected and discards stale HID state', () => {
  const state = createConnectedState();
  assert.equal(markNativeHostUnavailable(state, 'Connection lost'), true);
  assert.equal(state.hidDevice, null);
  assert.equal(state.deviceIdentity, null);
  assert.equal(state.deviceError, 'Connection lost');
  assert.equal(state.deviceErrorCode, 'host_unreachable');
  assert.equal(state.physicalImageCache.size, 0);
  assert.equal(state.physicalKeysDown.size, 0);
  assert.equal(state.hidReportCount, 0);
  assert.deepEqual(state.hidReports, []);
});

test('does not request repeated UI updates for the same unavailable host', () => {
  const state = createConnectedState();
  assert.equal(markNativeHostUnavailable(state, 'Connection lost'), true);
  assert.equal(markNativeHostUnavailable(state, 'Connection lost'), false);
});
