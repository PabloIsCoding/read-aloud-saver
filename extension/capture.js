// Unofficial Firefox add-on. No extension APIs, remote code or extra requests.
(() => {
  'use strict';
  if (location.origin !== 'https://chatgpt.com' || window !== window.top) return;
  const original = window.fetch;
  const installed = Symbol.for('local.readAloudSaver.v1');
  if (original[installed]) return;

  // Keep the manual link available if Firefox blocks automatic downloads.
  function notice(text, link) {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:2147483647;padding:12px 16px;border-radius:12px;background:#153b39;color:white;font:14px/1.5 system-ui;box-shadow:0 4px 20px #0003';
    box.setAttribute('role', 'status');
    box.textContent = text;
    if (link) {
      link.style.cssText = 'margin-left:14px;color:white;text-decoration:underline';
      box.append(link);
    }
    document.documentElement.append(box);
    setTimeout(() => box.remove(), link ? 60000 : 5000);
  }

  async function save(copy, title) {
    // blob() resolves only at end of stream. Abort or network errors reject it.
    const audio = await copy.blob();
    const header = new Uint8Array(await audio.slice(0, 4).arrayBuffer());
    if (header.join(',') !== '26,69,223,163') throw Error('Missing EBML header');
    const tail = new Uint8Array(await audio.slice(-4096).arrayBuffer());
    if (!tail.some(Boolean)) throw Error('Zero-filled tail');

    const base = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
    // Limit the UTF-8 filename length even with a non-Latin chat title.
    const name = Array.from(base).slice(0, 52).join('') || 'Read Aloud';
    const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    const url = URL.createObjectURL(audio);
    setTimeout(() => URL.revokeObjectURL(url), 120000);

    const link = document.createElement('a');
    link.href = url;
    link.download = name + ' - ' + stamp + 'Z.webm';
    link.textContent = 'Save again';
    notice('Audio ready · ' + (audio.size / 1048576).toFixed(1) + ' MiB', link);
    link.click();
  }

  function capture(...args) {
    // Return the original promise immediately. Only observe matching responses.
    const result = Reflect.apply(original, this, args);
    try {
      const input = args[0];
      const raw = typeof input === 'string' ? input : input.url || input.href;
      const url = new URL(raw, location.href);
      if (url.origin !== location.origin || !/\/synthesize\/?$/.test(url.pathname)) {
        return result;
      }
      const title = document.title;
      result.then(response => {
        const mime = response.headers.get('content-type') || '';
        if (response.status !== 200 || !/^(audio|video)\/webm\b/i.test(mime)) {
          notice('Read Aloud returned no full WebM response.');
          return;
        }
        const copy = response.clone();
        notice('Capturing Read Aloud. Keep this tab open.');
        return save(copy, title);
      }).catch(() => notice('Audio capture interrupted. Try Read Aloud again.'));
    } catch {
      // An unfamiliar request must never prevent playback.
    }
    return result;
  }

  Object.defineProperty(capture, installed, { value: true });
  window.fetch = capture;
})();
