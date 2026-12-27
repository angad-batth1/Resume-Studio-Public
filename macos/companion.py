"""Generate attribution and source evidence from this build, before signing."""
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
import re
import tarfile
import tomllib
from zipfile import ZipFile, ZIP_DEFLATED

from inputs import cache, inventory, obtain
from audit import scan, require
from texaudit import trace

reports = Path('tmp/reports')
build = Path('build')
tag = 'https://github.com/tectonic-typesetting/tectonic/tree/tectonic%400.17.0'
native = {
    'icu': ['LICENSE'],
    'libpng': ['LICENSE'],
    'freetype': ['LICENSE.TXT','docs/FTL.TXT','docs/GPLv2.TXT','src/bdf/README','src/pcf/README',
                 'src/base/fthash.c','include/freetype/internal/fthash.h','src/gzip/zlib.h','src/autofit/ft-hb.c','src/autofit/ft-hb.h'],
    'graphite2': ['COPYING','LICENSE'],
    'harfbuzz': ['COPYING','src/ms-use/COPYING'],
}


def link_objects():
    table = (build / 'link.map').read_text(errors='replace').split('# Sections:')[0]
    # Preserve archive and member names only. Never distribute raw compiler paths.
    lines = [entry.split('] ',1)[1].rsplit('/',1)[-1] for entry in table.splitlines() if entry.startswith('[')]
    objects = Counter(line.split('(')[0] for line in lines)
    expected = {'libicuuc.a','libicudata.a','libpng16.a','libgraphite2.a','libharfbuzz.a','libfreetype.a'}
    require({k for k in objects if k.endswith('.a')} == expected, 'Review native link changes')
    (reports / 'Link-objects.txt').write_text('\n'.join(lines)+'\n')
    return objects


def copyrights():
    texts = []
    for name, files in native.items():
        folder, = (build / name).iterdir()
        for path in files:
            texts.extend([(name+'/'+path).encode(), (folder / path).read_bytes()])
    for release in ('2.5.4','2.5.11'):
        with tarfile.open(cache / ('teckit-source.tar.gz' if release=='2.5.4' else 'teckit-2.5.11.tar.gz')) as t:
            for item in ('LICENSING.txt','License_LGPLv21.txt','License_CPLv05.txt'):
                name = f'teckit-{release}/license/{item}'
                texts.extend([name.encode(), t.extractfile(name).read()])
    with tarfile.open(cache / 'rust-src-1.94.0.tar.xz') as t:
        for path in ['COPYRIGHT','LICENSE-MIT','LICENSE-APACHE']:
            texts.extend([('Rust 1.94.0 '+path).encode(),t.extractfile('rust-src-1.94.0/'+path).read()])
    engine, = (build / 'engine').iterdir()
    texts.extend([b'Tectonic 0.17.0', (engine / 'LICENSE').read_bytes()])
    # Cargo declarations omit embedded C and C++ notices. Retain file-level grants.
    headers = defaultdict(list)
    for path in sorted((engine / 'crates').rglob('*')):
        if path.suffix not in ('.c','.h','.cc','.cpp','.hpp','.mm','.m','.rs') or not path.is_file():
            continue
        if 'harfbuzz/src/' in path.as_posix():
            continue
        for block in re.findall(rb'/\*.*?\*/|(?:^//[^\n]*\n)+', path.read_bytes(), re.S | re.M):
            if re.search(rb'copyright|licensed under|permission is hereby|public domain',block,re.I):
                headers[block].append(str(path.relative_to(engine)))
    for text, names in headers.items():
        texts.extend(['\n'.join(names).encode(),text])
    return texts


def crates(z, texts):
    objects = link_objects()
    used, targets, linked = set(), set(), set()
    rust = {n for n in objects if n.endswith('.rlib')}
    for e in map(json.loads,(build / 'artifacts.jsonl').read_text().splitlines()):
        if e['reason'] != 'compiler-artifact':
            continue
        key = e['package_id'].split('#')[-1].replace('@','-')
        used.add(key)
        for f in e['filenames']:
            if '/aarch64-apple-darwin/' in f:
                targets.add(key)
            if Path(f).name in objects or Path(f).name == 'tectonic':
                rust.discard(Path(f).name)
                linked.add(key)
    with tarfile.open(cache / 'rust-src-1.94.0.tar.xz') as t:
        lock = tomllib.loads(t.extractfile('rust-src-1.94.0/rust-src/lib/rustlib/src/rust/library/Cargo.lock').read().decode())
    standard = {p['name'].replace('-','_'):p for p in lock['package']}
    with (reports / 'Rust.csv').open('w',newline='') as f:
        table = csv.writer(f)
        table.writerow(['component','license or scope','evidence','source','notices','obligation'])
        for lib in sorted(rust):
            name = lib[3:].split('-')[0]
            require(name in standard, 'Unexpected Rust archive ' + lib)
            dep = standard[name]
            component = dep['name'] + '-' + dep['version']
            source = 'https://static.rust-lang.org/dist/2026-03-05/rust-src-1.94.0.tar.xz'
            terms = 'MIT OR Apache-2.0'
            if name == 'compiler_builtins':
                terms = 'MIT AND Apache-2.0 WITH LLVM-exception AND (MIT OR Apache-2.0)'
            if 'checksum' in dep:
                base = f"https://static.crates.io/crates/{dep['name']}/"
                filename = component + '.crate'
                obtain((base, filename, dep['checksum']))
                source = base + filename
                z.write(cache / filename, 'rust-library/' + filename)
                with tarfile.open(cache / filename) as t:
                    terms = tomllib.loads(t.extractfile(component+'/Cargo.toml').read().decode())['package']['license']
            table.writerow([component,terms,'link map',source,'Rust-COPYRIGHT.html',
                            'Keep Rust 1.94.0 and incorporated notices'])
        seen = set()
        for name, terms, files in json.loads(Path('docs/release/Tectonic-crates.json').read_text()):
            seen.add(name)
            workspace = terms == 'upstream workspace'
            folder = build / 'vendor' / name
            source = tag
            action = 'No executable evidence'
            if not workspace:
                manifest = folder / 'Cargo.toml'
                meta = tomllib.loads(manifest.read_text())['package']
                require(terms == meta['license'] and name == meta['name']+'-'+meta['version'], name)
                source = f"https://static.crates.io/crates/{meta['name']}/{name}.crate"
                if name not in used:
                    z.writestr('resolution/'+name+'/Cargo.toml', manifest.read_bytes())
                    files = ['resolver metadata only']
                else:
                    archive = cache / (name+'.crate')
                    z.write(archive,'upstream/'+archive.name)
                    texts.append(f'{name} | {terms}'.encode())
                    action = 'Retain license and notices'
                    if terms == 'MPL-2.0':
                        action = 'Retain MPL and provide covered source in companion'
                    if not files:
                        require(meta['repository']=='https://github.com/watchexec/watchexec',name)
                        rev = json.loads((folder / '.cargo_vcs_info.json').read_text())['git']['sha1']
                        files = ['Watchexec.txt from '+meta['repository']+'/blob/'+rev+'/LICENSE']
                        texts.append(Path('docs/notices/Watchexec.txt').read_bytes())
                    else:
                        for path in files:
                            texts.extend([path.encode(), (folder / path).read_bytes()])
            elif name in used:
                terms = 'Tectonic MIT and file-specific terms'
                files = ['Compiler-notices.txt']
                action = 'Review embedded grants and copyleft in compliance table'
            status = ('link map / executable' if name in linked else 'target build, may inline' if name in targets
                      else 'host build' if name in used else 'inactive lock entry')
            table.writerow([name,terms,status,source,' | '.join(files),action])
        require(used <= seen and len(used)==277 and len(rust)==10, 'Cargo inventory changed')


def javascript():
    lock = json.loads(Path('package-lock.json').read_text())['packages']
    with (reports / 'JavaScript.csv').open('w',newline='') as f:
        rows = csv.writer(f)
        rows.writerow(['package','version','declared terms','upstream','integrity','notice'])
        for pkg in ['react','react-dom','scheduler','zod','lucide-react','pdfjs-dist','tslib',
                    '@dnd-kit/core','@dnd-kit/sortable','@dnd-kit/utilities','@dnd-kit/accessibility']:
            item = lock['node_modules/'+pkg]
            rows.writerow([pkg,item['version'],item['license'],item['resolved'],item['integrity'],pkg.replace('/','-')+'.txt'])


def collect(output):
    reports.mkdir()
    texts = copyrights()
    javascript()
    # Node's consolidated notice omits at least nbytes in this release.
    extra = []
    with tarfile.open(cache / 'node-v22.17.0.tar.xz') as t:
        for item in t:
            if item.isfile() and re.fullmatch(r'node-v22\.17\.0/deps/[^/]+/(?:LICENSE[^/]*|COPYING)',item.name):
                extra.extend([item.name.encode(),t.extractfile(item).read()])
    require(b'node-v22.17.0/deps/nbytes/LICENSE' in extra, 'Missing nbytes notice')
    (reports / 'Node-additional.txt').write_bytes(b'\n\n'.join(extra))
    with ZipFile(output,'x') as z:
        crates(z,texts)
        (reports / 'Compiler-notices.txt').write_bytes(b'\n\n'.join(texts))
        trace(reports)
        files = [n for pkg in inventory['packages'].values() for n in pkg['files']]
        files += [n+'-source.tar.gz' for n in [*native,'tectonic']]
        files += ['rust-src-1.94.0.tar.xz','node-v22.17.0.tar.xz','latexchanges.tex']
        for name in files:
            z.write(cache / name,'upstream/'+name)
        for p in reports.iterdir():
            scan(p)
            z.write(p,'reports/'+p.name,compress_type=ZIP_DEFLATED)
        for name in Path('RELEASE-FILES.txt').read_text().splitlines():
            z.write(name,'project/'+name,compress_type=ZIP_DEFLATED)
        for filename, path in [('rebuild.py','macos/rebuild.py'),('README.md','docs/release/REBUILD.md'),
                               ('Rust-COPYRIGHT.html','tools/local/share/doc/rust/COPYRIGHT.html')]:
            z.write(path,filename,compress_type=ZIP_DEFLATED)
        z.writestr('SHA256SUMS',''.join(hashlib.sha256(z.read(n)).hexdigest()+'  '+n+'\n' for n in z.namelist()))
    with ZipFile(output) as z:
        require(z.testzip() is None,'Source archive failed integrity check')
    pointer = hashlib.sha256(output.read_bytes()).hexdigest()+'  '+output.name+'\n'
    (reports / 'Sources.sha256').write_text(pointer)
