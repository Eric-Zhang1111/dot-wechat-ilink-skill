"""Reproduce the alpha.2 runtime-only patch from the reviewed alpha.3 checkout."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_STORED

root = Path(__file__).resolve().parents[1]
target = root / 'updates' / 'alpha2-to-alpha3.zip'
files = ('cloud/index.mjs', 'cloud/oauth.mjs', 'cloud/page.mjs',
         'cloud/receiver.mjs', 'scripts/cloud-build.mjs')
if '2.0.0-alpha.3' not in (root / files[-1]).read_text(encoding='utf-8'):
    raise RuntimeError('Run only from the alpha.3 source revision')
target.parent.mkdir(exist_ok=True)
with ZipFile(target, 'w') as archive:
    for name in files:
        entry = ZipInfo(name, date_time=(2026, 12, 29, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        entry.compress_type = ZIP_STORED
        archive.writestr(entry, (root / name).read_bytes().replace(b'\r\n', b'\n'))
print(sha256(target.read_bytes()).hexdigest(), target.name)
