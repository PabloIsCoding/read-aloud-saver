// Sends the stored preference from the isolated world to the capture script.
(() => {
  'use strict';
  if (location.origin !== 'https://chatgpt.com' || window !== window.top) return;

  let revision = 0;

  function send(value) {
    window.dispatchEvent(new CustomEvent('read-aloud-saver:automatic', {
      detail: value !== false,
    }));
  }

  async function refresh() {
    const currentRevision = ++revision;
    try {
      const { automatic } = await browser.storage.local.get({ automatic: true });
      if (currentRevision === revision) send(automatic);
    } catch {
      if (currentRevision === revision) send(false);
    }
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, 'automatic')) return;
    revision++;
    send(changes.automatic.newValue);
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refresh();
  });

  refresh();
})();
