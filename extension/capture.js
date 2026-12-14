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
  // Use manual saving until Firefox supplies the preference. The page can
  // influence its own UI, but cannot write extension storage via this event.
  let automatic = false;
  window.addEventListener('read-aloud-saver:automatic', event => {
    if (typeof event.detail === 'boolean') automatic = event.detail;
  });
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
      const heading = document.createElement('strong');
      heading.textContent = 'Read Aloud Saver';
      status = document.createElement('div');
      status.setAttribute('role', 'status');
      links = document.createElement('div');
      panel.attachShadow({ mode: 'open' }).append(heading, status, links);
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
    const date = new Date();
    const offset = -date.getTimezoneOffset();
    const pad = n => String(n).padStart(2, '0');
    const zone = (offset < 0 ? '-' : '+') + pad(Math.floor(Math.abs(offset) / 60)) + pad(Math.abs(offset) % 60);
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('-');
    const stamp = day + ' ' + time + '.' + String(date.getMilliseconds()).padStart(3, '0') + ' ' + zone;
    return safeBase + ' - ' + stamp + '.webm';
  }

  function release(item) {
    clearTimeout(item.timer);
    ready.delete(item);
    item.row.remove();
    URL.revokeObjectURL(item.url);
    updatePanel();
  }

  async function save(audio, title, number) {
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
    links.append(row);
    report(automatic ? 'Audio ready. Check Firefox downloads.' : 'Audio ready. Choose a link to save it.');
    if (automatic) {
      try { link.click(); } catch { report('Audio ready. Use the save link.'); }
    }
  }

  function reportFailure(error, fallback) {
    if (error?.name === 'AbortError') {
      report('Read Aloud was cancelled. No file saved.');
    } else {
      report(error instanceof CaptureLimit ? error.message : fallback);
    }
  }

  async function observe(response, title) {
    let capturing = false;
    let failure = 'Could not copy the audio response.';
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
      const number = ++captureNumber;
      updatePanel();
      const copy = response.clone();
      failure = 'Audio stream interrupted. No file saved.';
      const audio = await readAudio(copy, mime);
      // Fetch may decompress the body, while Content-Length counts wire bytes.
      const length = response.headers.get('content-length');
      if (!response.headers.get('content-encoding') && /^\d+$/.test(length) && Number(length) !== audio.size) {
        report('Incomplete audio. No file saved.');
        return;
      }
      failure = 'Could not prepare the audio file.';
      await save(audio, title, number);
    } catch (error) {
      reportFailure(error, failure);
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
          error => reportFailure(error, 'Read Aloud request failed. No file saved.'),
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
