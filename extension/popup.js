'use strict';

const automatic = document.getElementById('automatic');
const error = document.getElementById('error');
document.getElementById('version').textContent =
  'v' + browser.runtime.getManifest().version;

let savedValue;

browser.storage.local.get({ automatic: true }).then(({ automatic: value }) => {
  savedValue = value !== false;
  automatic.checked = savedValue;
  automatic.disabled = false;
}).catch(() => {
  error.textContent = 'Could not load the setting. Reopen this popup to try again.';
});

automatic.addEventListener('change', async () => {
  automatic.disabled = true;
  error.textContent = '';
  try {
    await browser.storage.local.set({ automatic: automatic.checked });
    savedValue = automatic.checked;
  } catch {
    automatic.checked = savedValue;
    error.textContent = 'Could not save the setting. Try again.';
  } finally {
    automatic.disabled = false;
  }
});
