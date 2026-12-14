# Development

Use Node 24 and Python 3.11 or newer from the repository root.

```sh
node --test tests/*.cjs
python3 tools/package.py
```

For the two memory-intensive boundary tests, run `STRESS_CAPTURE=1 node --test tests/*.cjs`.
They exercise 128 MiB and one byte over with a mocked page.

The Python script writes a fixed-order, fixed-timestamp, uncompressed ZIP in
dist and prints its SHA-256. Run twice and compare. Only the seven runtime files in
extension ship. The Node tests mock the page, timer and download behavior,
using real Fetch streams. The 18 MiB payload is synthetic binary data.

## Installed add-on test

Use a disposable local environment with FFmpeg (libopus enabled). Development
dependencies are separate. The test uses web-ext's internal remote helper, so
keep its version pinned. It opens a temporary local Firefox debugging port
with prompts disabled only for the test profile. Run on a trusted machine.

```sh
npm install --no-save --package-lock=false playwright@1.66.0 web-ext@10.10.0
node_modules/.bin/playwright install firefox
node_modules/.bin/web-ext lint -s extension
node tools/firefox.mjs dist/read-aloud-saver-1.2.0.zip
```

All test page requests are intercepted. No login is needed. A generated
two-second tone tests playback to completion and both download modes. A
30-minute tone tests the downloaded bytes and the original response hash
without waiting for 30 minutes of playback. A second long transfer is
aborted when the caller has read half the bytes. A clone that finishes
first must produce an exact copy. An interrupted stream must produce no
link or download. The test checks the default storage
read, then simulates the mode event for manual saving. Test the toolbar
separately as described below. Screenshots in dist show a
390-pixel desktop viewport. They are not Android results.

## Manual checks before release

1. In two open test tabs, turn off **Automatic downloads** in the Firefox
   extension popup. Close and reopen the popup and reload one tab. Verify
   both tabs wait for **Save audio**, then check the saved bytes. Re-enable
   automatic downloads and check that only new completions auto-save.
2. Reproduce in stock Firefox on Linux, macOS and Windows. Check focus,
   keyboard activation, light/dark mode, 200% zoom, prompt-to-save and
   blocked automatic downloads. Verify links expire and the panel clears.
3. With permitted test content, compare normal playback and saved bytes.
   Inspect request counts without exporting HARs. Exercise slow streaming,
   midstream abort, stop playback, navigation, reload and repeated requests.
4. Monitor about:memory during overlapping long narrations and after expiry.
   Check the 128 MiB boundary and stalled transfers. Record peak and recovery.
5. Repeat on physical Firefox Android and GrapheneOS. Check background
   suspension, file opening, permissions, fallback taps and memory pressure.
6. Check duration, seeking near the end and resume after reopening in target
   players. Keep synthetic evidence separate from authorized live results.

Report only sanitized steps, versions and outcomes. Never attach credentials,
chat titles, user audio, network logs or HAR files.
