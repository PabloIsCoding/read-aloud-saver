"""Build the unsigned Firefox ZIP without transforming the source."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo
import json

root = Path(__file__).resolve().parents[1]
src = root / 'extension'
version = json.loads((src / 'manifest.json').read_bytes())['version']
out = root / 'dist' / f'read-aloud-saver-{version}.zip'
out.parent.mkdir(exist_ok=True)
with ZipFile(out, 'w') as archive:
    for name in ('manifest.json', 'capture.js', 'icon.svg', 'preferences.js',
                 'popup.html', 'popup.js', 'popup.css'):
        entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, (src / name).read_bytes())
print(sha256(out.read_bytes()).hexdigest(), out.name)
