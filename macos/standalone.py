"""Build the self-contained runtime solely from the pinned public inputs."""
import hashlib
from pathlib import Path
import json
import struct
import subprocess
import sys
import tarfile
from inputs import cache, inventory, node, compiler, compilerHash, compilerURL, texlive
import base64


def read(archive, member):
    with tarfile.open(cache / archive) as t:
        return t.extractfile(member).read()


def tex_files(maps_from):
    # English only. Hyperref requests a space metric, never a Dingbats outline.
    # TFM header, design size 10 pt, one character at slot 32, two widths.
    space = struct.pack('>12H9I', 15, 2, 32, 32, 2, 1, 1, 1, 0, 0, 0, 1,
                        0, 10 << 20, 1 << 24, 0, 1 << 18, 0, 0, 0, 0)
    files = {'language.dat': b'english hyphen.tex\n=american\n=usenglish\n',
             'tectonic-format-latex.tex': b'\\input xelatex.ini\n',
             'ckx.map': b'% empty\n', 'kanjix.map': b'% empty\n', 'pzdr.tfm': space}
    maps = {}
    for pkg in inventory['packages']:
        with tarfile.open(cache / (pkg + '.tar.xz')) as t:
            for name, (package, path, digest) in inventory['assets'].items():
                if package != pkg or name == 'pdfglyphlist.txt':
                    continue
                data = t.extractfile(path).read()
                if hashlib.sha256(data).hexdigest() != digest:
                    raise ValueError(name)
                files[name] = data
            if pkg in ('amsfonts', 'lm'):
                for member in t:
                    name = Path(member.name).name
                    if name in ('cm.map', 'cmextra.map', 'latxfont.map', 'lm-rm.map', 'symbols.map') and '/dvips/' in member.name:
                        maps_from[name] = [pkg, member.name]
                        maps[name] = t.extractfile(member).read()
    if len(maps) != 5:
        raise ValueError('Incomplete font map')
    files['pdftex.map'] = b'\n'.join(maps[k] for k in sorted(maps))
    files['pdfglyphlist.txt'] = files['glyphlist.txt']
    if files.keys() != inventory['assets'].keys():
        raise ValueError('Incorrect TeX file set')
    return files


def bundle(contents):
    resources = contents / 'Resources'
    notices = resources / 'Licenses'
    notices.mkdir()
    from audit import notice_files
    for path in [Path('LICENSE'), *(Path('docs/notices') / n for n in notice_files)]:
        (notices / path.name).write_bytes(path.read_bytes())
    for path in Path('tmp/reports').iterdir():
        (notices / path.name).write_bytes(path.read_bytes())
    license = read(node + '.tar.gz', node + '/LICENSE')
    if license != Path('macos/licenses/node-v22.17.0-LICENSE').read_bytes():
        raise ValueError('Node license changed')
    (notices / 'Node.txt').write_bytes(license)
    for pkg in ['react', 'react-dom', 'scheduler', 'zod', 'lucide-react', 'pdfjs-dist', 'tslib',
                '@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities', '@dnd-kit/accessibility']:
        text = Path('node_modules', pkg, 'LICENSE.txt' if pkg == 'tslib' else 'LICENSE').read_bytes()
        if text != (notices / (pkg.replace('/', '-') + '.txt')).read_bytes():
            raise ValueError('License mismatch for ' + pkg)
    binaries = {'node': read(node + '.tar.gz', node + '/bin/node')}
    for name, data in binaries.items():
        path = contents / 'MacOS' / name
        # Preserve Mach-O offsets and remove upstream CI account paths.
        path.write_bytes(data.replace(b'/Users/runner/', b'/build/worker/').replace(b'/Users/admin/', b'/build/tools/'))
        path.chmod(0o755)
        subprocess.run(['codesign', '-f', '-s', '-', '--options', 'runtime',
                        *(['--entitlements', 'macos/node.plist'] if name == 'node' else []), path], check=True)
    versions = json.loads(subprocess.check_output([contents / 'MacOS/node', '-p','JSON.stringify(process.versions)'],
                                                 env={'PATH':'/usr/bin:/bin'}))
    if versions['node'] != '22.17.0':
        raise ValueError('Wrong Node release')
    (notices / 'Node-versions.json').write_text(json.dumps(versions, indent=2)+'\n')
    maps = {}
    files = tex_files(maps)
    generated = {}
    digest = hashlib.sha256()
    for name, data in sorted(files.items()):
        digest.update(name.encode() + b'\0' + data)
        asset = inventory['assets'][name]
        asset[2] = hashlib.sha256(data).hexdigest()
        if asset[0] not in inventory['packages'] and name != 'pdftex.map':
            generated[name] = base64.b64encode(data).decode()
    archives = {'engine': [compilerURL+compiler, compilerHash]}
    for pkg, info in inventory['packages'].items():
        name = pkg+'.tar.xz'
        archives[pkg] = [texlive+name, info['files'][name]]
    manifest = dict(archives=archives, maps=maps, generated=generated, assets=inventory['assets'],
                    engine=hashlib.sha256(read(compiler,'tectonic')).hexdigest(), bundle=digest.hexdigest())
    (resources / 'runtime.json').write_text(json.dumps(manifest, sort_keys=True))
    (resources / 'setup.mjs').write_bytes(Path('macos/setup.mjs').read_bytes())
    (notices / 'Distribution.txt').write_bytes(Path('docs/release/Distribution.txt').read_bytes())


if __name__ == '__main__':
    bundle(Path(sys.argv[1]))
