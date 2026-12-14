const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { setImmediate: nextTurn } = require('node:timers/promises');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../extension/preferences.js'), 'utf8');

function harness(get) {
  const values = [];
  const window = new EventTarget();
  window.top = window;
  window.addEventListener('read-aloud-saver:automatic', event => values.push(event.detail));
  let change;
  const storage = {
    local: { get },
    onChanged: { addListener(callback) { change = callback; } },
  };
  vm.runInNewContext(source, {
    browser: { storage }, window, CustomEvent, location: new URL('https://chatgpt.com/'),
  });
  return { values, change, window };
}

test('storage changes win over a stale read, unrelated updates do nothing', async () => {
  const initial = Promise.withResolvers();
  const { values, change } = harness(() => initial.promise);
  change({ automatic: { newValue: false } }, 'local');
  change({ automatic: { newValue: true } }, 'sync');
  change({ unrelated: { newValue: true } }, 'local');
  initial.resolve({ automatic: true });
  await nextTurn();
  assert.deepEqual(values, [false]);
  change({ automatic: { oldValue: false } }, 'local');
  assert.deepEqual(values, [false, true]);
});

test('read failure uses manual mode and a restored page refreshes its preference', async () => {
  let failed = false;
  const { window, values } = harness(async defaults => {
    if (failed) return defaults;
    failed = true;
    throw Error('unavailable');
  });
  await nextTurn();
  assert.deepEqual(values, [false]);
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  await nextTurn();
  assert.deepEqual(values, [false, true]);
});
