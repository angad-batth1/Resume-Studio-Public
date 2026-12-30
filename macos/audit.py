"""Fail closed on unexpected files, local paths, credentials or runtime links."""
import base64
import getpass
import hashlib
import json
from pathlib import Path
import plistlib
import re
import socket
import subprocess as sp


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def scan(path):
    data = path.read_bytes()
    terms = [b'/Users/', b'%2FUsers%2F', b'file:///Users/', b'/private/tmp/', b'/var/folders/', b'/opt/homebrew/',
             b'/Volumes/Macintosh', b'Resume-Studio-Public', b'/home/runner/']
    for s in (getpass.getuser(), socket.gethostname(), str(Path.home())):
        if len(s) >= 6:
            terms.extend([s.encode(), base64.b64encode(s.encode()).rstrip(b'=')])
    lower = data.lower()
    for term in terms:
        for form in [term, term.decode().encode('utf-16-le'), term.decode().encode('utf-16-be')]:
            require(form.lower() not in lower, 'Local identity or path in ' + path.name)
    require(not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|gh[pousr]_[a-zA-Z0-9]{36}|\bAKIA[A-Z0-9]{16}\b|sk-(?:proj-)?[A-Za-z0-9_-]{36,}', data),
            'Possible credential in ' + path.name)
    return hashlib.sha256(data).hexdigest()


notice_files = ['Template.txt','sb2nov-MIT.txt','react.txt','react-dom.txt','scheduler.txt',
                'zod.txt','lucide-react.txt','pdfjs-dist.txt','tslib.txt',
                *['@dnd-kit-'+n+'.txt' for n in ('core','sortable','utilities','accessibility')]]


def audit(app):
    sp.run(['codesign', '--verify', '--deep', '--strict', app], check=True)
    c = app / 'Contents'
    plist = plistlib.loads((c / 'Info.plist').read_bytes())
    require(plist['CFBundleShortVersionString'] == '3.0' and plist['CFBundleVersion'] == '9', 'Unexpected version')
    require(plist['LSMinimumSystemVersion'] == '15.0' and
            plist['CFBundleIdentifier'] == 'local.resumestudio.public.launcher', 'Unexpected app metadata')
    resources = c / 'Resources'
    expected = {'Info.plist', '_CodeSignature/CodeResources'}
    for name in ('ResumeStudio', 'node'):
        path = c / 'MacOS' / name
        expected.add('MacOS/' + name)
        require(sp.check_output(['lipo', '-archs', path]).strip() == b'arm64', 'Wrong CPU')
        minimum = re.search(rb'minos\s+(\d+\.\d+)', sp.check_output(['otool', '-l', path]))
        require(minimum and float(minimum[1]) <= 15, 'Unexpected deployment target')
        for line in sp.check_output(['otool', '-L', path]).splitlines()[1:]:
            require(line.strip().startswith((b'/usr/lib/', b'/System/Library/')), 'External dependency')
    names = {'backend/service.mjs', 'dist/index.html', 'ResumeStudio.icns', 'template.txt',
             'config.json', 'runtime.json', 'setup.mjs'}
    require(json.loads((resources / 'config.json').read_bytes()) == {'port':4187}, 'Config')
    for pattern in ('index-*.css', 'index-*.js', 'pdf.worker.min-*.mjs'):
        asset, = (resources / 'dist/assets').glob(pattern)
        names.add('dist/assets/' + asset.name)
    names.update('Licenses/' + n for n in notice_files + ['LICENSE','Node.txt','Distribution.txt',
                 'JavaScript.csv','Node-versions.json','Node-additional.txt','Sources.sha256'])
    require((resources/'setup.mjs').read_bytes() == Path('macos/setup.mjs').read_bytes(), 'Setup script')
    expected.update('Resources/' + n for n in names)
    manifest = {}
    require(not sp.check_output(['xattr', '-r', app]).strip(), 'Unexpected app metadata')
    for path in app.rglob('*'):
        require(not path.is_symlink(), 'Unexpected symlink')
        if path.is_dir():
            require(any(n.startswith(str(path.relative_to(c)) + '/') for n in expected) or path == c, 'Unexpected folder')
            continue
        key = str(path.relative_to(c))
        require(key in expected and path.is_file() and path.stat().st_nlink == 1, 'Unexpected file ' + key)
        manifest[key] = scan(path)
    require(manifest.keys() == expected, 'Incomplete bundle')
    require((resources / 'template.txt').read_bytes() == Path('template.txt').read_bytes(), 'Unexpected template')
    print('Audited', len(manifest), 'files in', app.name, flush=True)
    return manifest
