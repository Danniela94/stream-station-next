const exeKey = path => typeof path === 'string' ? path.trim().replaceAll('/', '\\').toLowerCase() : '';
const linkedExe = profile => profile?.autoSwitchEnabled ? exeKey(profile.autoSwitchApplication) : '';

// Keep temporary activations out of the saved startup profile. References survive
// renames and changes in list order, and each profile retains its own active page.
export function createAutoProfileSession() {
  let home = null;
  let stack = [];

  function reconcile(profiles, current) {
    if (!stack.length) return;
    stack = stack.filter(({profile, target}) => profiles.includes(profile) && linkedExe(profile) === target);
    // Selecting another profile manually always takes precedence over a pending return.
    if (stack.at(-1)?.profile !== current) {
      stack = [];
      home = null;
    } else if (!profiles.includes(home)) {
      home = profiles.find(profile => !linkedExe(profile)) ?? null;
    }
  }

  function update(profiles, current, event) {
    reconcile(profiles, current);
    const previous = stack.at(-1)?.profile;
    const closed = new Set((event.closedApplications || []).map(exeKey));
    stack = stack.filter(entry => !closed.has(entry.target));
    const target = event.isNextWindow || event.focusChanged === false ? '' : exeKey(event.target);
    const match = target && profiles.find(profile => linkedExe(profile) === target);
    if (match) {
      if (!home) {
        home = !linkedExe(current) ? current : profiles.find(profile => !linkedExe(profile)) ?? null;
      }
      stack = stack.filter(entry => entry.profile !== match);
      stack.push({ profile: match, target });
    }
    const destination = stack.at(-1)?.profile ?? (previous ? home : null);
    if (!stack.length) home = null;
    return destination ?? current;
  }

  return {
    update,
    reconcile,
    targets: () => stack.map(entry => entry.target),
    startupIndex: (profiles, currentIndex) => profiles.includes(home) ? profiles.indexOf(home) : currentIndex
  };
}
