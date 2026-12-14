# Privacy

Read Aloud Saver has site access only to the top-level page on https://chatgpt.com.
It sends no information to its developer or external services. There is no
telemetry, external service or extra synthesis request.

The toolbar popup saves one boolean locally via Firefox storage, indicating
whether downloads are automatic. The extension sends that value to the page.
The site can observe or imitate this signal, but cannot use it to change the
stored setting. No title, audio, URL or activity record goes into extension
storage.

The wrapper forwards each fetch unchanged and checks its URL locally. For
matching requests it uses the page title, final URL, HTTP status, media type,
length, encoding and a copy of the audio stream. It does not inspect
request bodies, cookies, credentials or authentication headers. It does not read conversation text
from the page. Other scripts on that page can observe or change the in-page panel,
temporary audio links and wrapper.

Automatic downloads start enabled on first use. The file and its name
can disclose sensitive information, including the conversation title. Firefox
may record the download in its history. Your device may back up or sync files.
Temporary links expire after two minutes or earlier on eviction or document
destruction. Removing the extension does not erase downloads or history.
Delete those separately and reload existing tabs after removing the extension.
