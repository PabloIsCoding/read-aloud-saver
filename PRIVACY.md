# Privacy

Read Aloud Saver runs only in the top-level page on https://chatgpt.com.
It sends no information to its developer or any other recipient. There is no
telemetry, external service, persistent preference store or extra synthesis request.

The wrapper forwards each fetch unchanged and checks its URL locally. For
matching requests it uses the page title, final URL, HTTP status, media type
and a copy of the audio stream. It does not inspect request bodies, cookies,
credentials or authentication headers. It does not read conversation text
from the page. Other scripts on that page can observe or change the controls,
temporary audio links and wrapper.

Automatic downloads start enabled after each reload. The file and its name
can disclose sensitive information, including the conversation title. Firefox
may record the download in its history. Your device may back up or sync files.
Temporary links expire after two minutes or earlier on eviction or document
destruction. Removing the extension does not erase downloads or history.
Delete those separately and reload existing tabs after removing the extension.
