"""Fetch only published archives identified by the public release inventory."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tomllib

inventory = json.loads(Path('docs/release/TeX-inventory.json').read_text())
cache = Path('tmp/public-inputs')
texlive = 'https://ftp.math.utah.edu/pub/tex/historic/systems/texlive/2022/tlnet-final/archive/'


node = 'node-v22.17.0-darwin-arm64'
wheels = [
    ('https://files.pythonhosted.org/packages/47/bf/b1c10362a0d670ee8ae086d92c3ab795fca2a927e4ff25e7cd15224d3863/',
     'ds_store-1.3.1-py3-none-any.whl', 'fbacbb0bd5193ab3e66e5a47fff63619f15e374ffbec8ae29744251a6c8f05b5'),
    ('https://files.pythonhosted.org/packages/39/a1/4136777ed6a56df83e7c748ad28892f0672cbbcdc3b3d15a57df6ba72443/',
     'mac_alias-2.2.2-py3-none-any.whl', '504ab8ac546f35bbd75ad014d6ad977c426660aa721f2cd3acf3dc2f664141bd'),
]


compiler = 'tectonic-0.17.0-aarch64-apple-darwin.tar.gz'
compilerURL = 'https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.17.0/'
compilerHash = 'a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667'


def obtain(item):
    base, name, digest = item
    path = cache / name
    if not path.exists() and '--offline' not in sys.argv:
        temp = path.with_name(name + '.partial')
        subprocess.run(['curl', '-qfsSL', '--proto', '=https', '--retry', '3',
                        '--max-time', '180', '-o', temp, base + name if base.endswith('/') else base], check=True)
        if fingerprint(temp, digest) != digest:
            raise ValueError('Checksum mismatch: ' + name)
        temp.replace(path)
    if path.is_symlink() or fingerprint(path, digest) != digest:
        raise ValueError('Invalid archive: ' + name)


def fingerprint(path, expected):
    return hashlib.new('sha256' if len(expected) == 64 else 'sha512', path.read_bytes()).hexdigest()


if __name__ == '__main__':
    cache.mkdir(exist_ok=True, parents=True)
    tasks = wheels + [
        ('https://raw.githubusercontent.com/latex3/latex2e/677a0faec3ada45402c67ba34d9a34e3dd9d5479/base/dropped-documentation/',
         'latexchanges.tex', '2841cc13b92a8cf7a9eab0e35c9d52dccb27c116b193c8e18059fa5489ff0c3c'),
        ('https://codeload.github.com/silnrsi/teckit/tar.gz/refs/tags/v2.5.11', 'teckit-2.5.11.tar.gz',
         '54084e84fc4eb406f1d849f11ba5ba0913b1453c4d16b9946590931723a6297c'),
        ('https://nodejs.org/dist/v22.17.0/', 'node-v22.17.0.tar.xz',
         '7a3ef2aedb905ea7926e5209157266e2376a5db619d9ac0cba3c967f6f5db4f9'),
        ('https://codeload.github.com/silnrsi/teckit/tar.gz/refs/tags/2.5.4', 'teckit-source.tar.gz',
         '7d4cc8c3d7c3687eec15e98fb7c68b03570cf2d0175b0b172eee319c90a97019'),
        ('https://nodejs.org/dist/v22.17.0/', node + '.tar.gz',
         '615dda58b5fb41fad2be43940b6398ca56554cbe05800953afadc724729cb09e'),
        ('https://codeload.github.com/tectonic-typesetting/tectonic/tar.gz/refs/tags/tectonic%400.17.0',
         'tectonic-source.tar.gz', '30adda98f67dd5389844f6023adeeb54b5475c17a54b777900644468fbc9765d'),
        ('https://codeload.github.com/microsoft/vcpkg/tar.gz/a62ce77d56ee07513b4b67de1ec2daeaebfae51a',
         'vcpkg-source.tar.gz', '6bb68555a0653a5ff62b2133dd9b96896322ae53e6c4e1f7d9cb8df051b77ca5'),
    ]
    tasks += [(texlive, name, digest) for package in inventory['packages'].values()
              for name, digest in package['files'].items()]
    if '--beta' in sys.argv:
        tasks = wheels + [t for t in tasks if t[1].startswith('node-v') or
                          t[1] in {p+'.tar.xz' for p in inventory['packages']}]
        tasks.append((compilerURL, compiler, compilerHash))
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        list(pool.map(obtain, tasks))
    print('Verified', len(tasks), 'upstream archives')
    if '--review-sources' in sys.argv:
        with tarfile.open(cache / 'tectonic-source.tar.gz') as archive:
            lock = tomllib.loads(archive.extractfile('tectonic-tectonic-0.17.0/Cargo.lock').read().decode())
        crates = [(f"https://static.crates.io/crates/{p['name']}/",
                   f"{p['name']}-{p['version']}.crate", p['checksum'])
                  for p in lock['package'] if 'checksum' in p]
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            list(pool.map(obtain, crates))
        print('Verified', len(crates), 'Cargo registry sources')
