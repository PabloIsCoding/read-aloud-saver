# Release review · 14 December 2026

**Hold all distribution.** No developer agreement, signing request or
submission has been made for this build.

## Terms and branding

[European terms](https://openai.com/policies/eu-terms-of-use/) prohibit
automated or programmatic extraction of data or output. A user initiating
playback and the lack of extra requests do not establish an exception.
A manual link still relies on programmatic capture.
[Service terms](https://openai.com/policies/service-terms/) limit voice
conversation output to noncommercial use and restrict standalone recordings.
The wording describes voice conversations. Its application to Read Aloud
is uncertain. Obtain clarification covering saving and distribution before
live use or release. Check other jurisdictions separately.

Use a neutral title and original icon following the [brand guidelines](https://openai.com/brand/).
Keep descriptive references in the listing. Name availability and trademark
clearance remain open.

## Mozilla

- [Static content script](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/content_scripts)
  MAIN support starts at 128 per MDN compatibility data. Use Desktop 140
  and Android 142 for [built-in data declarations](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
  The manifest declares required none. Android eligibility is provisional.
- Review [add-on policies](https://extensionworkshop.com/documentation/publish/add-on-policies/)
  at submission. Disclose automatic saving prominently and include PRIVACY.md
  even though there is no transmission. Reassess consent and privacy policy
  requirements before any data-flow change.
- [Listed and unlisted distribution](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)
  both involve Mozilla signing for ordinary release Firefox and can undergo
  review. Listed gives public discovery and managed updates. Unlisted needs
  independent delivery and update planning. Neither is authorized yet.
- Keep the existing Gecko ID stable and verify availability before signing.
  Code is supplied directly without minification or compilation. No separate
  source transformation is needed. Supply the source and build instructions
  if requested or if a build step is introduced.

## Draft listing

**Read Aloud Saver**

Automatically save completed Read Aloud narrations from chatgpt.com as
original WebM files on your device.

Start Read Aloud and keep the tab open. Automatic downloads start enabled.
Switch them off in the Firefox extension popup to save manually. Firefox
remembers this preference locally. The four most recent links stay available
for up to two minutes. Filenames include the conversation title and local
time. Firefox may ask where to save. Some players may have limited seeking.
No extra synthesis requests, external servers or telemetry. Independent and
unofficial. No affiliation with OpenAI or Mozilla.

## Reviewer notes

The only site access is a static top-frame match. Inspect capture.js for the
page-world wrapper, cloned response, local blob URL and download anchor.
The storage permission is for the automatic download setting alone. The
isolated preferences.js script sends one boolean to the page. The site can
influence the in-page UI but has no message channel for storage writes.
Use CONTRIBUTING.md to reproduce with synthetic responses and no account.
See PRIVACY.md for history, filenames and retention.

## Checklist

- [x] Preserve prototype and build a reproducible unsigned ZIP.
- [x] Pass mocked tests, Mozilla lint and installed synthetic Linux tests on
  Playwright Firefox 162. Short playback passed. The long fixture contained
  18,685,496 bytes. A separate Firefox check exercised the installed popup
  document and manual downloads in an open tab and a reloaded tab. No live
  ChatGPT results for version 1.2.0 yet.
- [ ] Resolve terms, naming and permission for live testing.
- [ ] Complete the manual matrix, including actual Android. Omit Android
  from distribution if unverified. Review aggregate memory before release.
- [x] Add a persistent toolbar control following feedback on manual mode.
  Filename templates, remuxing and CI remain deferred.
- [ ] Review final screenshots with synthetic data, listing, license holder,
  privacy statement, version and ZIP hash. Recheck current policies.
- [ ] Obtain explicit owner approval for each external publication, developer
  agreement and signing channel.
