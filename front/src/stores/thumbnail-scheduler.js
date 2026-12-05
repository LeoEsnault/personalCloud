export function createThumbnailScheduler({ load, onLoaded, onError, concurrency = 3, delay = 150 }) {
  const visible = new Map();
  const queued = new Map();
  const active = new Map();
  let timer;

  function pump() {
    while (active.size < concurrency) {
      const item = [...queued.values()].find(candidate => visible.has(candidate.key) && !active.has(candidate.key));
      if (!item) return;
      queued.delete(item.key);
      const controller = new AbortController();
      active.set(item.key, controller);
      Promise.resolve()
        .then(() => controller.signal.aborted ? undefined : load(item, controller.signal))
        .then(result => {
          if (!controller.signal.aborted && visible.has(item.key)) onLoaded(item, result);
        })
        .catch(error => {
          if (!controller.signal.aborted && visible.has(item.key)) onError(item, error);
        })
        .finally(() => {
          active.delete(item.key);
          if (!timer) pump();
        });
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      pump();
    }, delay);
  }

  function show(item) {
    visible.set(item.key, item);
    const request = active.get(item.key);
    if (!request || request.signal.aborted) queued.set(item.key, item);
    schedule();
  }

  function hide(key) {
    visible.delete(key);
    queued.delete(key);
    active.get(key)?.abort();
    schedule();
  }

  function clear() {
    clearTimeout(timer);
    timer = undefined;
    visible.clear();
    queued.clear();
    for (const controller of active.values()) controller.abort();
  }

  return { show, hide, clear };
}
