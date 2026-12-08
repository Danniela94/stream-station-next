export function createSerialQueue() {
  let tail = Promise.resolve();

  return {
    enqueue(task) {
      if (typeof task !== 'function') return Promise.reject(new TypeError('queue_task_required'));
      const result = tail.then(task);
      tail = result.catch(() => {});
      return result;
    },
  };
}
