# Read Aloud Saver

An independent, unofficial Firefox add-on for saving completed Read Aloud
narrations from chatgpt.com. Unaffiliated with OpenAI and Mozilla.

**Private development build.** Unsigned. Distribution is on hold pending
[terms review and platform testing](docs/release.md). MIT covers the code
only. It grants no rights to audio or permission to extract it.

## Temporary installation

In Firefox Desktop open `about:debugging#/runtime/this-firefox`, choose
**Load Temporary Add-on**, and select the unsigned extension ZIP or
`extension/manifest.json` from the source tree. Reload any existing test tabs.
Firefox removes the temporary install on restart. No Network Monitor settings,
API key, external converter or userscript manager are needed.

## Behavior

Open **Firefox Extensions → Read Aloud Saver** to set **Automatic downloads**
before starting a narration. The switch starts on. Clearing it selects
manual mode for all tabs, including after reloads. Changing the setting
affects captures that finish afterwards. Disable the extension and reload
to turn off capture altogether.

Keep the tab open. When a new matching response arrives, a panel appears
near the top right of the page. In manual mode, click **Save audio** there
when ready. The toolbar popup holds the preference. It does not list files.
The four most recent links last up to two minutes. In automatic mode check
Firefox downloads before using the fallback link to avoid saving twice.

If there is no panel, check that Firefox lists the add-on as enabled and
that you reloaded the tab after installing it. Replaying a cached narration
may produce no new fetch. The extension cannot save a response it never sees.
A full page reload destroys pending captures and temporary links.

Files use the conversation title at request time and local time at
completion, with a numeric UTC offset, for example
`Field notes - 2026-12-14 21-30-02.291 +0100.webm`.
[Privacy and local traces](PRIVACY.md)

## Design and limits

- Two scripts run at document start on the top-level chatgpt.com page.
  The MAIN script wraps fetch. An isolated script reads the local preference
  and sends a boolean to the page. Only the toolbar popup writes to storage.
  No background page, downloads API, or runtime dependencies.
- The page can see or imitate the mode event, replace the wrapper, tamper
  with the panel or forge matching responses. It cannot change the saved
  preference through the event. Missing settings default to auto-save on
  first install. While a read is pending or if it fails, links stay manual.
- One capture per matching fetch. A repeated script installation is ignored.
  Separate retries or replays can save the same audio again. No message IDs,
  request bodies or audio fingerprints are tracked.
- Both URLs must match the origin and end in /synthesize or /synthesize/.
  Only HTTP 200 audio/webm or video/webm passes. Header and zero-tail checks
  catch some corruption. They cannot establish completeness after a clean
  early EOF without a known length or prove that a stream contains Opus.
  Where available, unencoded Content-Length must match. A changed endpoint or
  transport may silently stop capture.
- Four concurrent reads, each limited to 128 MiB and 20 minutes of transfer
  time after headers. At 75 kb/s, 128 MiB represents about four hours of
  audio. Four ready files plus four reads could represent 1 GiB before
  temporary allocations and browser buffers. [Cloning](https://developer.mozilla.org/en-US/docs/Web/API/Response/clone)
  can queue data on the slower branch. These limits cannot cap total memory.
- Cancelling just the playback reader can leave the copy running. If the
  page aborts the underlying fetch during transfer, the extension discards
  the partial audio. Stopping playback or switching chats may trigger either
  behavior. There is no retry or extra synthesis request.
- The bytes stay unchanged. Streaming WebM may lack duration or seek indexes.
  Compare local stream-copy remuxes on the target player before adding code.
  WebM rewriting can add cues and duration. Ogg Opus changes the container
  and needs correct timing, pre-skip and page checksums. Neither guarantees
  that an audiobook app remembers position. Avoid shipping a media parser
  or FFmpeg in the extension.

For a local comparison with a permitted synthetic file, use FFmpeg:

```sh
ffmpeg -i input.webm -map 0:a:0 -c:a copy indexed.webm
ffmpeg -i input.webm -map 0:a:0 -c:a copy comparison.opus
```

See [development and tests](CONTRIBUTING.md) and [changes](CHANGELOG.md).
