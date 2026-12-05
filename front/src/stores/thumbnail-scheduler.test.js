import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createThumbnailScheduler } from './thumbnail-scheduler.js';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(condition) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (condition()) return;
    await pause(10);
  }
  throw new Error('Délai dépassé pendant le test');
}

test('ignore les éléments traversés rapidement et charge ceux encore visibles', async () => {
  const requested = [];
  const loaded = [];
  const scheduler = createThumbnailScheduler({
    delay: 20,
    load: async item => { requested.push(item.key); return item.key; },
    onLoaded: (item, result) => loaded.push(result),
    onError: error => { throw error; },
  });
  try {
    for (let index = 0; index < 30; index++) {
      scheduler.show({ key: `ancienne-${index}` });
      scheduler.hide(`ancienne-${index}`);
    }
    scheduler.show({ key: 'visible-1' });
    scheduler.show({ key: 'visible-2' });
    await waitFor(() => loaded.length === 2);
    assert.deepEqual(requested, ['visible-1', 'visible-2']);
  } finally {
    scheduler.clear();
  }
});

test('annule les requêtes hors écran et retire les éléments invisibles en attente', async () => {
  const requested = [];
  const errors = [];
  let running = 0;
  let maximum = 0;
  const scheduler = createThumbnailScheduler({
    delay: 0,
    load: (item, signal) => new Promise((resolve, reject) => {
      requested.push(item.key);
      running++;
      maximum = Math.max(maximum, running);
      signal.addEventListener('abort', () => { running--; reject(new Error('annulé')); }, { once: true });
    }),
    onLoaded: () => {},
    onError: (item, error) => errors.push(error),
  });
  try {
    ['a', 'b', 'c', 'ancien'].forEach(key => scheduler.show({ key }));
    await waitFor(() => requested.length === 3);
    scheduler.hide('ancien');
    scheduler.hide('a');
    scheduler.show({ key: 'nouveau' });
    await waitFor(() => requested.includes('nouveau'));
    assert.equal(requested.includes('ancien'), false);
    assert.equal(maximum, 3);
    assert.deepEqual(errors, []);
  } finally {
    scheduler.clear();
  }
});

test('ne publie pas une ancienne réponse si un élément redevient visible', async () => {
  const pending = [];
  const loaded = [];
  const scheduler = createThumbnailScheduler({
    concurrency: 1,
    delay: 0,
    load: () => new Promise(resolve => pending.push(resolve)),
    onLoaded: (item, result) => loaded.push(result),
    onError: (item, error) => { throw error; },
  });
  try {
    scheduler.show({ key: 'photo' });
    await waitFor(() => pending.length === 1);
    scheduler.hide('photo');
    scheduler.show({ key: 'photo' });
    pending[0]('ancien');
    await waitFor(() => pending.length === 2);
    assert.deepEqual(loaded, []);
    pending[1]('nouveau');
    await waitFor(() => loaded.length === 1);
    assert.deepEqual(loaded, ['nouveau']);
  } finally {
    scheduler.clear();
  }
});
