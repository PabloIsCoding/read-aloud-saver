// Unofficial Firefox add-on. No extension APIs, remote code or extra requests.
(() => {
  'use strict';
  const origin = 'https://chatgpt.com';
  if (location.origin !== origin || window !== window.top) return;

  const original = window.fetch;
  const installed = Symbol.for('local.readAloudSaver.v1');
  if (typeof original !== 'function' || original[installed]) return;

  const requestURL = Object.getOwnPropertyDescriptor(Request.prototype, 'url').get;
  const urlHref = Object.getOwnPropertyDescriptor(URL.prototype, 'href').get;
  const maxBytes = 128 * 1024 * 1024;
  const maxActive = 4;
  const maxReady = maxActive;
  const ready = new Set();
  let active = 0;
  let captureNumber = 0;
  let automatic = true;
  let panel;
  let status;
  let links;
  let message = '';
  let messageTimer;

  function updatePanel() {
    if (!active && !ready.size && !message) {
      panel?.remove();
      panel = undefined;
      return;
    }
    if (!panel) {
      panel = document.createElement('section');
      panel.setAttribute('aria-label', 'Read Aloud Saver');
      panel.style.cssText = [
        'position:fixed;top:64px;right:16px;z-index:2147483647',
        'box-sizing:border-box;max-width:min(320px,calc(100vw - 32px))',
        'max-height:min(320px,calc(100dvh - 80px));overflow:auto',
        'padding:10px 14px;border:1px solid #8888;border-radius:10px',
        'color-scheme:light dark;background:Canvas;color:CanvasText',
        'font:14px/1.5 system-ui;box-shadow:0 4px 16px #0003',
      ].join(';');
      const label = document.createElement('label');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = automatic;
      toggle.addEventListener('change', () => { automatic = toggle.checked; });
      label.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:4px';
      label.append(toggle, 'Auto-save on this page');
      status = document.createElement('div');
      status.setAttribute('role', 'status');
      links = document.createElement('div');
      panel.append(label, status, links);
    }
    if (!panel.isConnected) document.documentElement.append(panel);
    const progress = active === 1 ? 'Capturing 1 narration. Keep this tab open.'
      : active > 1 ? 'Capturing ' + active + ' narrations. Keep this tab open.' : '';
    status.textContent = [message, progress].filter(Boolean).join(' ');
  }

  function report(text) {
    message = text;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => {
      message = '';
      updatePanel();
    }, 7000);
    updatePanel();
  }

  function matches(raw, base) {
    if (!raw) return false;
    const url = new URL(raw, base);
    return url.origin === origin && /\/synthesize\/?$/.test(url.pathname);
  }

  function inputURL(input) {
    if (typeof input === 'string') return input;
    if (typeof input !== 'object' || input === null) return;
    // The native getters brand-check their receiver without reading input properties.
    try { return Reflect.apply(requestURL, input, []); } catch {}
    try { return Reflect.apply(urlHref, input, []); } catch {}
  }

  class CaptureLimit extends Error {}

  async function readAudio(copy, mime) {
    const reader = copy.body.getReader();
    const chunks = [];
    const chunkSize = 1024 * 1024;
    let chunk = new Uint8Array(chunkSize);
    let used = 0;
    let size = 0;
    let complete = false;
    let expired = false;
    const timeout = setTimeout(() => {
      expired = true;
      // A clone's cancellation can stay pending until the playback branch ends.
      void reader.cancel().catch(() => {});
    }, 20 * 60 * 1000);
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (expired) throw new CaptureLimit('Audio capture exceeded 20 minutes.');
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new CaptureLimit('Audio exceeds the 128 MiB capture limit.');
        // Copy into fixed blocks to bound overhead even for very small input chunks.
        for (let offset = 0; offset < value.byteLength;) {
          if (used === chunkSize) {
            chunks.push(chunk);
            chunk = new Uint8Array(chunkSize);
            used = 0;
          }
          const length = Math.min(chunkSize - used, value.byteLength - offset);
          chunk.set(value.subarray(offset, offset + length), used);
          used += length;
          offset += length;
        }
      }
      complete = true;
      chunks.push(chunk.subarray(0, used));
      return new Blob(chunks, { type: mime });
    } finally {
      clearTimeout(timeout);
      if (!complete) void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  function filename(title) {
    const clean = title.replace(/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ').trim().replace(/^[. ]+/, '');
    const base = Array.from(clean).slice(0, 48).join('').replace(/[. ]+$/, '') || 'Read Aloud';
    const safeBase = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(base) ? '_' + base : base;
    const stamp = new Date().toISOString().replace(/:/g, '-');
    return safeBase + ' - ' + stamp + '.webm';
  }

  function release(item) {
    clearTimeout(item.timer);
    ready.delete(item);
    item.row.remove();
    URL.revokeObjectURL(item.url);
    updatePanel();
  }

  async function save(copy, title, mime, number) {
    const audio = await readAudio(copy, mime);
    const header = new Uint8Array(await audio.slice(0, 4).arrayBuffer());
    if (audio.size <= 4 || header.join(',') !== '26,69,223,163') {
      report('Audio capture failed validation.');
      return;
    }
    const tail = new Uint8Array(await audio.slice(-4096).arrayBuffer());
    if (!tail.some(Boolean)) {
      report('Audio capture failed validation.');
      return;
    }

    if (ready.size === maxReady) release(ready.values().next().value);
    const row = document.createElement('div');
    const link = document.createElement('a');
    link.style.cssText = 'color:LinkText;text-decoration:underline;display:inline-block;padding:6px 0';
    link.download = filename(title);
    link.textContent = 'Save audio ' + number;
    link.title = link.download;
    link.setAttribute('aria-label', link.textContent + ' (' + link.download + ')');
    row.append(link, ' · ' + (audio.size / 1048576).toFixed(2) + ' MiB');
    const url = URL.createObjectURL(audio);
    const item = { row, url, timer: setTimeout(() => release(item), 120000) };
    ready.add(item);
    link.href = url;
    report('Audio ready.');
    links.append(row);
    if (automatic) {
      try { link.click(); } catch { report('Audio ready. Use the save link.'); }
    }
  }

  async function observe(response, title) {
    let capturing = false;
    try {
      const mime = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      if (!matches(response.url) || response.status !== 200 || !/^(audio|video)\/webm$/.test(mime)) {
        report('Read Aloud returned no full WebM response.');
        return;
      }
      if (active >= maxActive) {
        report('Capture limit reached. Try again after another narration finishes.');
        return;
      }
      active++;
      capturing = true;
      updatePanel();
      await save(response.clone(), title, mime, ++captureNumber);
    } catch (error) {
      report(error instanceof CaptureLimit ? error.message : 'Audio capture interrupted. Try Read Aloud again.');
    } finally {
      if (capturing) {
        active--;
        updatePanel();
      }
    }
  }

  function capture(...args) {
    // Preserve the exact promise, arguments, receiver and synchronous exceptions.
    const result = Reflect.apply(original, this, args);
    try {
      if (matches(inputURL(args[0]), location.href)) {
        const title = document.title;
        void result.then(
          response => observe(response, title),
          () => report('Audio capture interrupted. Try Read Aloud again.'),
        ).catch(() => {});
      }
    } catch {
      // An unfamiliar request must never prevent playback.
    }
    return result;
  }

  Object.defineProperty(capture, installed, { value: true });
  window.fetch = capture;
})();
