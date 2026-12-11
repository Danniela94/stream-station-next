export function containsOpenTarget(actionId, config) {
  return actionId === 'system.open' || actionId === 'system.openFolder'
    || (actionId === 'multi.action' && Array.isArray(config?.steps)
      && config.steps.some((step) => containsOpenTarget(step?.actionId, step?.config)
        || (step?.type === 'condition' && [step.thenSteps, step.elseSteps].some((branch) => Array.isArray(branch) && branch.some((item) => containsOpenTarget(item?.actionId, item?.config))))))
    || (actionId === 'system.switch' && Array.isArray(config?.tasks)
      && config.tasks.some((task) => containsOpenTarget(task?.actionId, task?.config)));
}

export function createOpenActionDeduplicator(guardMs = 1000) {
  const requests = new Map();

  return async function runOpenActionOnce(actionId, config, runAction) {
    const key = JSON.stringify([actionId, config]);
    const now = Date.now();
    const existing = requests.get(key);
    if (existing && (existing.running || now - existing.startedAt < guardMs)) {
      await existing.promise;
      return;
    }

    const entry = { startedAt: now, running: true, promise: null };
    entry.promise = Promise.resolve().then(() => runAction(actionId, config));
    requests.set(key, entry);
    const scheduleCleanup = () => {
      entry.running = false;
      const remaining = Math.max(0, guardMs - (Date.now() - entry.startedAt));
      const cleanup = setTimeout(() => {
        if (requests.get(key) === entry) requests.delete(key);
      }, remaining);
      cleanup.unref?.();
    };
    entry.promise.then(scheduleCleanup, scheduleCleanup);
    await entry.promise;
  };
}
