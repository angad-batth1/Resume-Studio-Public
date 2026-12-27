"""Validate TeX Live package manifests and trace each flat runtime file."""
import csv
import hashlib
from pathlib import Path
import re
import tarfile
import struct
from inputs import cache, inventory, texlive
from standalone import tex_files


def obligations(pkg, license):
    actions = {
        'amsfonts': 'OFL 1.1 fonts, retain names and terms. Styles retain verbatim grant.',
        'url': 'HOLD. Header says LPPL version 2 or later. Confirm permission.',
        'lm': 'GUST. Retain work and notices. No font changes.',
        'unicode-data': 'Unicode data terms. Retain permission and copyright with data.',
        'glyphlist': 'Apache 2.0. Preserve license and notices. Identical second filename.',
        'hyphen-base': 'Verbatim patterns only.',
        'cm': 'Knuth. Retain original metrics and names.',
        'preprint': 'LPPL fullpage. Retain complete work and notices.',
        'xetex': 'X11. Preserve copyright and permission.',
    }
    if pkg in actions:
        return actions[pkg]
    if license.startswith('lppl'):
        return 'LPPL. Keep complete work and notices. Preserve file-specific versions.'
    return {'mit':'Retain MIT notice.', 'pd':'Public domain. Retain origin.'}[license]


def check(pkg, info):
    names = set()
    docs = {}
    for filename in info['files']:
        with tarfile.open(cache / filename) as archive:
            files = {f.name for f in archive if f.isfile()}
            obj, = [n for n in files if n.endswith('.tlpobj')]
            record = archive.extractfile(obj).read().decode()
            fields = dict(l.split(' ', 1) for l in record.splitlines() if ' ' in l)
            if (fields['name'] != filename.removesuffix('.tar.xz') or fields['revision'] != info['revision']
                    or set(re.findall(r'^ (?:RELOC/)?(\S+)', record, re.M)) != files - {obj}):
                raise ValueError(filename)
            if filename == pkg + '.tar.xz':
                metadata = fields
            names.update(files)
            for name in files:
                if name.lower().endswith(('manifest.txt', 'manifest-latin-modern.txt')):
                    docs[name] = archive.extractfile(name).read().decode(errors='replace')
    status = 'TeX Live file lists matched'
    if pkg == 'lm':
        manifest = docs['doc/fonts/lm/MANIFEST-Latin-Modern.TXT']
        want = set(re.findall(r'^ +(\S+/\S+\.\w+)$', manifest, re.M))
        if len(want) != 1070 or not {p.lower() for p in want} <= {p.lower() for p in names}:
            raise ValueError(pkg)
        status += ', 1070 GUST paths matched ignoring case'
    if pkg == 'amsfonts':
        want = set()
        for line in docs['source/latex/amsfonts/manifest.txt'].splitlines():
            if line.endswith(':'):
                folder = line[:-1]
            elif '.' in line:
                want.add(folder + '/' + line)
        if len(want) != 630 or not want <= names:
            raise ValueError(pkg)
        status += ', 630 AMS paths matched'
    if pkg in ('latex', 'tools', 'hyperref'):
        manifest, = docs.values()
        want = set(re.findall(r'^(?:% )?([a-zA-Z0-9][a-zA-Z0-9_-]*\.[a-zA-Z0-9]+)(?:\s|$)', manifest, re.M))
        missing = want - {Path(n).name for n in names} - {'LaTeX2.09'}
        if pkg == 'latex':
            if missing != {'latexchanges.tex'} or not (cache / 'latexchanges.tex').is_file():
                raise ValueError(pkg)
            status += ', latexchanges.tex supplied separately from matching upstream tag'
        elif pkg == 'hyperref':
            if missing != {'backref.drv','hyperref.drv','nameref.drv','hycheck.tex','hylatex.ltx'}:
                raise ValueError(pkg)
            with tarfile.open(cache / 'hyperref.source.tar.xz') as t:
                installer = t.extractfile('source/latex/hyperref/hyperref.ins').read()
            for filename in missing - {'hylatex.ltx'}:
                if ('\\file{' + filename + '}').encode() not in installer:
                    raise ValueError(filename)
            status += ', four derived files in hyperref.ins. hylatex.ltx removed upstream cf19d89'
        elif missing:
            raise ValueError(pkg)
        else:
            status += ', named files matched'
    return metadata, status


def font_version(blob, name):
    if name.endswith('.pfb'):
        match = re.search(rb'/version\s*\(([^)]+)\)', blob[:8192])
        return match[1].decode() if match else ''
    if name.endswith('.otf'):
        for i in range(struct.unpack_from('>H', blob, 4)[0]):
            tag, _, offset, _ = struct.unpack_from('>4sIII', blob, 12 + i * 16)
            if tag == b'name':
                _, count, storage = struct.unpack_from('>3H', blob, offset)
                for j in range(count):
                    platform, _, _, key, size, pos = struct.unpack_from('>6H', blob, offset + 6 + 12*j)
                    if key == 5 and platform in (0,3):
                        start = offset + storage + pos
                        return blob[start:start + size].decode('utf-16-be')
        raise ValueError(name)
    return ''


def trace(out):
    data = tex_files()
    packages = {}
    with (out / 'TeX-packages.csv').open('w', newline='') as f:
        rows = csv.writer(f)
        rows.writerow(['package','TL2022 revision','catalogue version','CTAN','terms','action','checks','upstream archives'])
        for pkg, info in inventory['packages'].items():
            meta, status = check(pkg, info)
            terms = info['license']
            if pkg == 'url':
                terms = 'LPPL 2+ per header (ambiguous)'
            elif pkg == 'unicode-data':
                terms = 'Unicode data notices for tables, LPPL for package'
            if pkg == 'amsfonts':
                terms = 'OFL 1.1 fonts, verbatim styles'
            version = meta.get('catalogue-version','')
            action = obligations(pkg, terms)
            packages[pkg] = [info['revision'], version, terms, action, texlive + pkg + '.tar.xz']
            rows.writerow([pkg, info['revision'], version, meta.get('catalogue-ctan',''), terms,
                           action, status, ' '.join(texlive+n for n in info['files'])])
    with (out / 'TeX-files.csv').open('w', newline='') as f:
        rows = csv.writer(f)
        rows.writerow(['file','package','origin','TL revision','catalogue version','terms','action','source','embedded version','SHA256'])
        for name, (pkg, path, _) in inventory['assets'].items():
            blob = data[name]
            if pkg == 'amsfonts + lm':
                details = [packages['amsfonts'][0] + ' + ' + packages['lm'][0],'','AMS / GUST','Join five unchanged map fragments. Keep both works.','standalone.py']
            elif pkg == 'configuration':
                details = ['build 6','','MIT','Retain project license.','standalone.py']
            else:
                details = packages[pkg]
            rows.writerow([name, pkg, path, *details, font_version(blob, name),hashlib.sha256(blob).hexdigest()])
