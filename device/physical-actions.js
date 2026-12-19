export const PROFILE_NAVIGATION_ACTION_IDS = Object.freeze([
  'profile.gotoProfile', 'profile.gotoPage', 'profile.folder', 'profile.folderBack', 'profile.nextPage', 'profile.previousPage',
]);

export const PHYSICAL_TRIGGER_ACTION_IDS = Object.freeze([
  'star.panel',
  'system.open', 'system.openFolder', 'system.website', 'system.hotkey', 'system.text',
  'multi.action', 'system.switch', 'media.playPause', 'media.mute', 'media.previous',
  'media.next', 'media.stop', 'media.volumeUp', 'media.volumeDown',
]);

export function isProfileNavigationAction(actionId) {
  return PROFILE_NAVIGATION_ACTION_IDS.includes(actionId);
}

export function shouldRunPhysicalActionOnEdge(actionId, config, edge) {
  if (edge !== 'press' && edge !== 'release') return false;
  if (isProfileNavigationAction(actionId)) return edge === 'press';
  if (!PHYSICAL_TRIGGER_ACTION_IDS.includes(actionId)) return false;
  const configuredEdge = config?.triggerEdge === 'release' ? 'release' : 'press';
  return configuredEdge === edge;
}
