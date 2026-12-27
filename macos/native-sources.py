"""Review the candidate native source set against the pinned vcpkg port recipes."""
from inputs import cache, obtain
import concurrent.futures
import re
import tarfile

github = 'https://codeload.github.com/'
gitlab = 'https://gitlab.freedesktop.org/'
sources = {
    'freetype': gitlab + 'freetype/freetype/-/archive/VER-2-13-3/freetype-VER-2-13-3.tar.gz',
    'graphite2': github + 'silnrsi/graphite/tar.gz/92f59dcc52f73ce747f1cdc831579ed2546884aa',
    'harfbuzz': github + 'harfbuzz/harfbuzz/tar.gz/11.3.3',
    'icu': 'https://github.com/unicode-org/icu/releases/download/release-74-2/icu4c-74_2-src.tgz',
    'libpng': github + 'pnggroup/libpng/tar.gz/v1.6.50',
}

with tarfile.open(cache / 'vcpkg-source.tar.gz') as t:
    tasks = []
    for f in t:
        name = f.name.split('/')[2] if f.name.count('/') == 3 else ''
        if name in sources and f.name.endswith('/portfile.cmake'):
            hashes = re.findall(rb'SHA512\s+([0-9a-f]{128})', t.extractfile(f).read())
            tasks.append((sources[name], name + '-source.tar.gz', hashes[-1].decode()))
    if len(tasks) != len(sources):
        raise ValueError('Missing vcpkg port')
with concurrent.futures.ThreadPoolExecutor(4) as pool:
    list(pool.map(obtain, tasks))
print('Verified', len(tasks), 'vcpkg upstream archives')
