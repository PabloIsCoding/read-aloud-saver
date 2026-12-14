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

When a matching narration starts streaming, a small panel appears.
Auto-save starts enabled. Clear **Auto-save on this page** before completion
to use the numbered links instead. This setting lasts until the document
reloads, including across in-page navigation. A fast first response can save
before you have time to switch. Disable the extension and reload to stop capture.

Keep the tab open. Check Firefox downloads before using the fallback link
to avoid saving twice. The panel reports when audio is ready, not whether
the browser wrote it to disk. Up to four links remain for two minutes each.
Files use the conversation title at request time and a UTC timestamp.
[Privacy and local traces](PRIVACY.md)

## Design and limits

- One top-level MV3 script at document start. No background page, privileged
  messaging, downloads API, storage permission or runtime dependencies.
  The page match itself grants access to chatgpt.com.
- MAIN lets the script wrap the same fetch function the page uses. An isolated
  content script alone cannot see those calls. A bridge would still need
  page code and would introduce an untrusted message boundary. The page can
  replace the wrapper, tamper with UI or forge matching responses. No control
  rendered inside the page should be treated as trusted browser UI.
- One capture per matching fetch. A repeated script installation is ignored.
  Separate retries or replays can save the same audio again. No message IDs,
  request bodies or audio fingerprints are tracked.
- Both URLs must match the origin and end in /synthesize or /synthesize/.
  Only HTTP 200 audio/webm or video/webm passes. Header and zero-tail checks
  catch some corruption. They cannot establish completeness after a clean
  early EOF or prove that a stream contains Opus. A changed endpoint or
  transport may silently stop capture.
- Four concurrent reads, each limited to 128 MiB and 20 minutes of transfer
  time after headers. At 75 kb/s, 128 MiB represents about four hours of
  audio. Four ready files plus four reads could represent 1 GiB before
  temporary allocations and browser buffers. [Cloning](https://developer.mozilla.org/en-US/docs/Web/API/Response/clone)
  can queue data on the slower branch. Stopping playback may leave the
  clone downloading. Neither a memory ceiling nor immediate cancellation
  of both consumers is guaranteed.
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
