export function markNativeHostUnavailable(state, message) {
  const wasConnected = state.hidDevice?.native === true;
  const changed = wasConnected
    || state.deviceErrorCode !== 'host_unreachable'
    || state.deviceError !== message;

  state.deviceError = message;
  state.deviceErrorCode = 'host_unreachable';
  state.physicalImageCache.clear();
  if (wasConnected) {
    state.hidDevice = null;
    state.deviceIdentity = null;
    state.physicalKeysDown.clear();
    state.hidReportCount = 0;
    state.hidReports = [];
  }
  return changed;
}
