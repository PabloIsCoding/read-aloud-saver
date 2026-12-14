import { firefox } from 'playwright';
import {
  findFreeTcpPort,
  connectWithMaxRetries,
} from '../node_modules/web-ext/lib/firefox/remote.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
// Test-only dependencies. Launch an ephemeral profile and intercept all page traffic.
function tone(seconds) {
  return execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=' + seconds,
      '-c:a',
      'libopus',
      '-f',
      'webm',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
}
let bytes = tone(2);
const port = await findFreeTcpPort();
const browser = await firefox.launch({
  args: ['-start-debugger-server', String(port)],
  firefoxUserPrefs: {
    'devtools.debugger.remote-enabled': true,
    'devtools.debugger.prompt-connection': false,
    'devtools.chrome.enabled': true,
    'media.autoplay.default': 0,
  },
});
try {
  console.log(browser.version(), port);
  const remote = await connectWithMaxRetries({ port, maxRetries: 30 });
  console.log(
    await remote.installTemporaryAddon(resolve(process.argv[2]), false),
  );
  remote.disconnect();
  const page = await browser.newPage({
    viewport: { width: 390, height: 800 },
    timezoneId: 'Europe/Madrid',
  });
  page.setDefaultTimeout(5000);
  let count = 0;
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === 'https://chatgpt.com/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<title>Field notes</title><body></body>',
      });
    if (url === 'https://chatgpt.com/test/synthesize') {
      count++;
      return route.fulfill({
        contentType: 'audio/webm; codecs=opus',
        body: bytes,
      });
    }
    return route.abort();
  });
  await page.goto('https://chatgpt.com/');
  assert.equal(await page.evaluate(() => window.fetch.name), 'capture');
  const run = () =>
    page.evaluate(async () => {
      const audio = new Audio(
        URL.createObjectURL(await (await fetch('/test/synthesize')).blob()),
      );
      await audio.play();
      await new Promise((r) => (audio.onended = r));
      return audio.currentTime;
    });
  const [file, time] = await Promise.all([
    page.waitForEvent('download'),
    run(),
  ]);
  console.log(time, file.suggestedFilename());
  assert(time > 1.9);
  assert.deepEqual(fs.readFileSync(await file.path()), bytes);
  // Exercise the MAIN script independently of the toolbar. The first
  // automatic download already required a real isolated preference read.
  const mode = (value) =>
    page.evaluate((detail) => {
      dispatchEvent(new CustomEvent('read-aloud-saver:automatic', { detail }));
    }, value);
  const stamp =
    /^Field notes - (\d{4}-\d{2}-\d{2}) (\d{2}-\d{2}-\d{2}\.\d{3}) (\+0[12]00)\.webm$/.exec(
      file.suggestedFilename(),
    );
  assert(stamp);
  const local = stamp[1] + 'T' + stamp[2].replaceAll('-', ':') + stamp[3];
  assert(Math.abs(Date.parse(local) - Date.now()) < 60000);
  await mode(false);
  let auto = false;
  page.once('download', () => (auto = true));
  await run();
  assert(!auto);
  assert.equal(count, 2);
  await page.screenshot({ path: 'dist/manual.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'dist/dark.png' });
  const [manual] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link').last().click(),
  ]);
  assert.deepEqual(fs.readFileSync(await manual.path()), bytes);
  await mode(true);
  bytes = tone(1800);
  const [long, digest] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.evaluate(async () => {
      const data = await (
        await fetch(new Request('/test/synthesize'))
      ).arrayBuffer();
      return Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
      );
    }),
  ]);
  assert.equal(count, 3);
  assert.deepEqual(
    Buffer.from(digest),
    createHash('sha256').update(bytes).digest(),
  );
  assert(fs.readFileSync(await long.path()).equals(bytes));
  // Stop partway through a real Fetch body using AbortController.
  await page.reload();
  const afterStop = [];
  page.on('download', (file) => afterStop.push(file));
  const stopped = await page.evaluate(async (size) => {
    const controller = new AbortController();
    const response = await fetch('/test/synthesize', {
      signal: controller.signal,
    });
    // Bound each read even if the entire fixture is available at once.
    const reader = response.body.getReader({ mode: 'byob' });
    let received = 0;
    while (received < size / 2) {
      const { done, value } = await reader.read(
        new Uint8Array(Math.min(64 * 1024, Math.ceil(size / 2) - received)),
      );
      if (done) throw Error('Fixture ended too soon');
      received += value.byteLength;
    }
    controller.abort();
    try {
      await reader.read(new Uint8Array(64 * 1024));
      return { received, error: 'none' };
    } catch (error) {
      return { received, error: error.name };
    }
  }, bytes.length);
  console.log('Stopped', stopped);
  assert(stopped.received < bytes.length);
  assert.equal(stopped.error, 'AbortError');
  // The clone may drain the full response before the playback side stops.
  // Never accept a truncated download, regardless of which branch wins.
  const status = page.getByRole('status');
  await page
    .getByText(/cancelled|interrupted|Incomplete|Audio ready/)
    .waitFor();
  console.log('After stopping:', await status.innerText());
  if ((await status.innerText()).includes('Audio ready')) {
    if (!afterStop.length) await page.waitForEvent('download');
    assert.equal(afterStop.length, 1);
    assert(fs.readFileSync(await afterStop[0].path()).equals(bytes));
  } else {
    assert.equal(await page.getByRole('link').count(), 0);
    assert.equal(afterStop.length, 0);
  }
  assert.equal(count, 4);
  console.log(
    'PASS: automatic, manual, and 30-minute fixture',
    bytes.length,
    'bytes',
  );
} finally {
  await browser.close();
}
