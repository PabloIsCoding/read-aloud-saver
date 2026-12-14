const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { setImmediate: nextTurn, setTimeout: delay } = require('node:timers/promises');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../extension/capture.js'), 'utf8');
const origin = 'https://chatgpt.com';
const endpoint = origin + '/backend-api/synthesize?fixture=1';

function fixture(size = 8192) {
  const bytes = Buffer.alloc(size, 0x7f);
  bytes.set([0x1a, 0x45, 0xdf, 0xa3]);
  return bytes;
}

function webm(body = fixture(), options = {}) {
  const response = new Response(body, {
    status: options.status ?? 200,
    headers: { 'content-type': options.mime ?? 'audio/webm; codecs=opus' },
  });
  // Synthetic responses have no final URL. Supply the Fetch redirect result.
  Object.defineProperty(response, 'url', { value: options.url ?? endpoint });
  return response;
}

function harness({ href = origin + '/c/test', top = true, mode = true } = {}) {
  const events = new EventTarget();
  const setMode = value => events.dispatchEvent(
    new CustomEvent('read-aloud-saver:automatic', { detail: value }),
  );
  const calls = [];
  const created = new Map();
  const revoked = [];
  const clicks = [];
  const timers = new Map();
  let time = 0;
  let timerId = 0;
  let downloadBlocked = false;

  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.attributes = new Map();
      this.style = {};
    }

    attachShadow() { return this; }

    get isConnected() {
      return this === root || Boolean(this.parentNode?.isConnected);
    }

    append(...children) {
      for (const child of children) {
        this.children.push(child);
        if (typeof child === 'object') child.parentNode = this;
      }
    }

    appendChild(child) {
      this.append(child);
      return child;
    }

    remove() {
      if (this.parentNode) {
        const siblings = this.parentNode.children;
        siblings.splice(siblings.indexOf(this), 1);
        this.parentNode = null;
      }
    }

    setAttribute(name, value) { this.attributes.set(name, value); }

    click() {
      if (downloadBlocked) throw Error('simulated download restriction');
      clicks.push(this);
    }
  }

  const root = new Element('html');
  const document = { documentElement: root, title: 'Topic', createElement: tag => new Element(tag) };
  const responses = [];
  const original = function (...args) {
    calls.push({ receiver: this, args });
    return responses.shift();
  };

  class TestURL extends URL {
    static createObjectURL(blob) {
      const key = 'blob:fixture/' + created.size;
      created.set(key, blob);
      return key;
    }

    static revokeObjectURL(key) { revoked.push(key); }
  }
  Object.defineProperty(TestURL.prototype, 'href', Object.getOwnPropertyDescriptor(URL.prototype, 'href'));
  const context = vm.createContext({
    Blob, URL: TestURL, Request, document,
    location: new URL(href),
    fetch: original,
    addEventListener: events.addEventListener.bind(events),
    setTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { callback, at: time + delay });
      return id;
    },
    clearTimeout: id => timers.delete(id),
  });
  context.window = context;
  context.top = top ? context : {};
  const install = () => vm.runInContext(source, context);
  install();
  if (mode !== null) setMode(mode);

  return {
    setMode,
    calls, clicks, created, revoked, document, original, install,
    resolve: value => vm.runInContext('Promise', context).resolve(value),
    get fetch() { return context.fetch; },
    blockDownloads: blocked => { downloadBlocked = blocked; },
    request(input, promise, init, receiver = context) {
      responses.push(promise);
      return context.fetch.call(receiver, input, init);
    },
    elements(tag) {
      function find(element) {
        return [
          ...(element.tag === tag ? [element] : []),
          ...element.children.filter(child => typeof child === 'object').flatMap(find),
        ];
      }
      return find(root);
    },
    advance(ms) {
      time += ms;
      for (const [id, timer] of timers) {
        if (timer.at <= time) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
  };
}

async function until(predicate) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(5);
  }
  assert.ok(predicate(), 'expected capture state was never reached');
}

function pendingStream() {
  let controller;
  const stream = new ReadableStream({ start(started) { controller = started; } });
  return { stream, controller };
}

test('retains the original promise, receiver, arguments and all 18 MiB of audio', async () => {
  const page = harness();
  const bytes = fixture(18 * 1024 * 1024);
  const { stream, controller } = pendingStream();
  const response = webm(stream);
  // Exercise an earlier fetch wrapper returning a promise from another realm.
  const original = Promise.resolve(response);
  const receiver = {};
  const init = { method: 'POST' };
  const result = page.request(new Request(endpoint), original, init, receiver);
  assert.equal(result, original);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].receiver, receiver);
  assert.equal(page.calls[0].args[1], init);
  assert.equal(await result, response);
  const playback = response.arrayBuffer();
  controller.enqueue(Uint8Array.from(bytes.subarray(0, 1024 * 1024)));
  await nextTurn();
  assert.equal(page.clicks.length, 0);
  assert.equal(page.created.size, 0);
  for (let offset = 1024 * 1024; offset < bytes.length; offset += 1024 * 1024) {
    controller.enqueue(Uint8Array.from(bytes.subarray(offset, offset + 1024 * 1024)));
  }
  controller.close();
  assert.deepEqual(Buffer.from(await playback), bytes);
  await until(() => page.clicks.length === 1);
  assert.deepEqual(Buffer.from(await [...page.created.values()][0].arrayBuffer()), bytes);
  const link = page.elements('a')[0];
  assert.match(link.download, /^Topic - .*\.webm$/);
  page.advance(120001);
  assert.deepEqual(page.revoked, [link.href]);
  assert.equal(page.elements('a').length, 0);
});

test('finishes concurrent responses independently and uses the title at request time', async () => {
  const page = harness();
  const wrapper = page.fetch;
  page.install();
  assert.equal(page.fetch, wrapper);
  const slow = pendingStream();
  page.document.title = '../ . First:?';
  page.request('/backend-api/synthesize', page.resolve(webm(slow.stream)));
  page.document.title = 'Second';
  page.request(new URL(endpoint), page.resolve(webm()));
  await until(() => page.clicks.length === 1);
  assert.match(page.clicks[0].download, /^Second - /);
  slow.controller.enqueue(fixture());
  slow.controller.close();
  await until(() => page.clicks.length === 2);
  assert.match(page.clicks[1].download, /^First - /);
  assert.notEqual(page.clicks[0].href, page.clicks[1].href);
});

test('leaves unrelated traffic and excluded pages alone', async () => {
  for (const settings of [{ href: 'https://example.com' }, { top: false }]) {
    const page = harness(settings);
    assert.equal(page.fetch, page.original);
  }
  const page = harness();
  const inputs = [
    '/backend-api/synthesize-extra',
    '/backend-api/synthesize/file',
    'https://example.com/synthesize',
    { get url() { throw Error('unexpected property access'); } },
  ];
  let propertyReads = 0;
  inputs.push({ get href() { propertyReads++; return endpoint; } });
  for (const input of inputs) {
    const response = webm();
    response.clone = () => assert.fail('unrelated response was cloned');
    const original = page.resolve(response);
    assert.equal(page.request(input, original), original);
    assert.equal(await original, response);
  }
  assert.equal(propertyReads, 0);
  assert.equal(page.elements('section').length, 0);
  assert.equal(page.created.size, 0);
});

test('rejects unusable results and retains the original response for playback', async () => {
  const page = harness();
  for (const response of [
    webm(fixture(), { status: 206 }),
    webm(fixture(), { mime: 'audio/webm+unexpected' }),
    webm(fixture(), { url: 'https://example.com/synthesize' }),
    webm(fixture(), { url: origin + '/api/other' }),
    webm(Buffer.alloc(8192, 1)),
    webm(Buffer.concat([fixture(), Buffer.alloc(4096)])),
  ]) {
    assert.equal(await page.request(endpoint, page.resolve(response)), response);
    assert.equal((await response.arrayBuffer()).byteLength > 0, true);
  }
  const fault = new TypeError('network failure');
  const rejected = Promise.reject(fault);
  assert.equal(page.request(endpoint, rejected), rejected);
  await assert.rejects(rejected, error => error === fault);
  const aborted = pendingStream();
  const response = await page.request(endpoint, page.resolve(webm(aborted.stream)));
  const playback = response.arrayBuffer();
  aborted.controller.enqueue(fixture());
  aborted.controller.error(new DOMException('cancelled', 'AbortError'));
  await assert.rejects(playback, { name: 'AbortError' });
  await until(() => page.elements('div').some(el => el.textContent?.includes('cancelled')));
  assert.equal(page.created.size, 0);
  assert.equal(page.clicks.length, 0);
});

test('offers a manual link after a blocked automatic click and with automatic mode off', async () => {
  const page = harness();
  page.blockDownloads(true);
  page.request(endpoint, page.resolve(webm()));
  await until(() => page.elements('a').length === 1);
  assert.equal(page.clicks.length, 0);
  page.blockDownloads(false);
  page.elements('a')[0].click();
  assert.equal(page.clicks.length, 1);
  page.setMode(false);
  page.request(endpoint, page.resolve(webm()));
  await until(() => page.elements('a').length === 2);
  assert.equal(page.clicks.length, 1);
});

test('bounds concurrent captures and retained links without limiting playback', async () => {
  const page = harness();
  const streams = Array.from({ length: 4 }, pendingStream);
  for (const { stream } of streams) {
    page.request(endpoint, page.resolve(webm(stream)));
  }
  const bytes = fixture();
  const excess = await page.request(endpoint, page.resolve(webm(bytes)));
  assert.deepEqual(Buffer.from(await excess.arrayBuffer()), bytes);
  assert.equal(page.created.size, 0);
  for (const { controller } of streams) {
    controller.enqueue(bytes);
    controller.close();
  }
  await until(() => page.clicks.length === 4);
  const firstUrl = page.clicks[0].href;
  page.request(endpoint, page.resolve(webm(bytes)));
  await until(() => page.clicks.length === 5);
  assert.equal(page.elements('a').length, 4);
  assert.deepEqual(page.revoked, [firstUrl]);
  page.advance(120001);
  assert.equal(page.elements('section').length, 0);
  assert.deepEqual(new Set(page.revoked), new Set(page.created.keys()));
});

test('timeout stops only the capture branch and frees its slot', async () => {
  const page = harness();
  const slow = pendingStream();
  const response = await page.request(endpoint, page.resolve(webm(slow.stream)));
  page.advance(20 * 60 * 1000 + 1);
  await nextTurn();
  slow.controller.enqueue(fixture());
  slow.controller.close();
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), fixture());
  await nextTurn();
  assert.equal(page.created.size, 0);
  page.request(endpoint, page.resolve(webm()));
  await until(() => page.clicks.length === 1);
});

if (process.env.STRESS_CAPTURE === '1') {
  for (const extra of [0, 1]) {
    test('128 MiB plus ' + extra + ' bytes preserves playback and enforces the limit', async () => {
      const page = harness();
      const chunk = fixture(1024 * 1024);
      let sent = 0;
      const body = new ReadableStream({
        pull(controller) {
          if (sent++ < 128) return controller.enqueue(chunk);
          if (extra) controller.enqueue(chunk.subarray(0, extra));
          controller.close();
        },
      });
      const response = await page.request(endpoint, page.resolve(webm(body)));
      let played = 0;
      for await (const part of response.body) played += part.byteLength;
      assert.equal(played, 128 * chunk.length + extra);
      if (extra) {
        await until(() => page.elements('div').some(el => /128 MiB/.test(el.textContent)));
        assert.equal(page.created.size, 0);
      } else {
        await until(() => page.clicks.length === 1);
        assert.equal(page.created.get(page.clicks[0].href).size, played);
      }
    });
  }
}

test('missing or malformed preference defaults to manual, switching affects only new completions', async () => {
  const page = harness({ mode: null });
  page.setMode('true');
  await page.request(endpoint, page.resolve(webm()));
  await until(() => page.elements('a').length === 1);
  assert.equal(page.clicks.length, 0);
  page.setMode(true);
  assert.equal(page.clicks.length, 0);
  const slow = pendingStream();
  await page.request(endpoint, page.resolve(webm(slow.stream)));
  page.setMode(false);
  slow.controller.enqueue(fixture());
  slow.controller.close();
  await until(() => page.created.size === 2);
  assert.equal(page.clicks.length, 0);
});

test('cancelling only the playback reader allows the independent copy to finish', async () => {
  const page = harness();
  const { stream, controller } = pendingStream();
  const response = await page.request(endpoint, page.resolve(webm(stream)));
  const reader = response.body.getReader();
  const bytes = fixture();
  controller.enqueue(bytes.subarray(0, 4096));
  await reader.read();
  const cancel = reader.cancel();
  await nextTurn();
  assert.equal(page.clicks.length, 0);
  controller.enqueue(bytes.subarray(4096));
  controller.close();
  await cancel;
  await until(() => page.clicks.length === 1);
  assert.deepEqual(Buffer.from(await page.created.get(page.clicks[0].href).arrayBuffer()), bytes);
});

test('aborting the source midway discards partial bytes and allows a new capture', async () => {
  const page = harness();
  const { stream, controller } = pendingStream();
  const response = await page.request(endpoint, page.resolve(webm(stream)));
  const original = response.arrayBuffer();
  controller.enqueue(fixture());
  await nextTurn();
  controller.error(new DOMException('private reason', 'AbortError'));
  await assert.rejects(original, { name: 'AbortError' });
  await until(() => page.elements('div').some(el => /cancelled/.test(el.textContent)));
  assert.equal(page.created.size, 0);
  assert.equal(page.clicks.length, 0);
  page.request(endpoint, page.resolve(webm()));
  await until(() => page.clicks.length === 1);
});

test('rejects short identity responses, ignores encoded transfer length', async () => {
  const page = harness();
  for (const encoded of [false, true]) {
    const response = webm();
    response.headers.set('content-length', '10000');
    if (encoded) response.headers.set('content-encoding', 'gzip');
    await page.request(endpoint, page.resolve(response));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fixture());
    if (!encoded) {
      await until(() => page.elements('div').some(el => /Incomplete/.test(el.textContent)));
      assert.equal(page.created.size, 0);
    }
  }
  await until(() => page.clicks.length === 1);
});
