# Changes

## 1.2.0 · Unreleased

- Select manual mode in the Firefox toolbar before playback. The storage
  permission keeps this single choice across tabs and reloads.
- Use local time with a UTC offset in filenames. Isolate the save links
  from page styles and distinguish cancellation from other interruptions.
- Reject unencoded responses with an inconsistent length. Test playback
  reader cancellation separately from aborting a source transfer.

## 1.1.0 · Private build

- Added manual saving for the current page and a grouped list of recent audio links.
- Check final URL and WebM media type, bound stream reads, expire links and
  remove unsafe filename characters. Preserve the original fetch promise.
- Added reproducible packaging, privacy notes, synthetic tests and an Android
  manifest floor. Android testing is pending.
- Shortened the working title to Read Aloud Saver.

## 1.0.0 · Personal prototype

Automatic WebM saving from a cloned fetch response with a temporary fallback link.
