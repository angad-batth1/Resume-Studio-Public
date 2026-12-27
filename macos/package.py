"""Local Apple Silicon QA image. Never install, notarize or publish from here."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess as sp
import sys
import tempfile

from audit import audit, scan, require

app = Path('Resume Studio.app')
root = Path.cwd()
offline = ['--offline'] if '--offline' in sys.argv else []


def run(*args, **kwargs):
    sp.run(args, check=True, **kwargs)


@contextmanager
def mount(image, target, readonly=False):
    run('hdiutil', 'attach', '-nobrowse', '-noautoopen', '-owners', 'off',
        '-readonly' if readonly else '-readwrite', '-mountpoint', target, image)
    try:
        yield target
    finally:
        run('hdiutil', 'detach', target)


def image(work, dmg, manifest):
    from layout import layout, DSStore, Alias
    raw = work / 'stage.dmg'
    target = work / 'volume'
    run('swiftc', '-module-cache-path', 'tmp/mac-build/modules', '-target', 'arm64-apple-macos15.0',
        'macos/Installer.swift', '-o', work / 'render')
    run(work / 'render', work)
    run('hdiutil', 'create', '-size', '320m', '-fs', 'HFS+', '-volname', 'Resume Studio', raw)
    with mount(raw, target) as disk:
        (disk / '.background').mkdir()
        run('tiffutil', '-cathidpicheck', work / 'install-1.tiff', work / 'install-2.tiff',
            '-out', disk / '.background/install.tiff')
        run('ditto', '--noextattr', '--norsrc', '--noacl', app, disk / app)
        (disk / 'Applications').symlink_to('/Applications')
        layout(disk)
    run('hdiutil', 'convert', raw, '-format', 'UDZO', '-o', dmg)
    run('hdiutil', 'verify', dmg)
    with mount(dmg, target, True) as disk:
        print('Volume entries:', sorted(p.name for p in disk.iterdir()), flush=True)
        require({p.name for p in disk.iterdir()} == {app.name, 'Applications', '.DS_Store', '.background'},
                'Unexpected disk entries')
        require(os.readlink(disk / 'Applications') == '/Applications', 'Applications shortcut')
        require(list((disk / '.background').iterdir()) == [disk / '.background/install.tiff'], 'Background')
        with DSStore.open(str(disk / '.DS_Store'), 'r') as store:
            view = store['.']['icvp']
            alias = Alias.from_bytes(view['backgroundImageAlias'])
            require(alias.volume.posix_path == '/Volumes/Resume Studio'
                    and alias.target.posix_path == '/.background/install.tiff'
                    and view['iconSize'] == 112 and view['backgroundType'] == 2
                    and all('backgroundColor' + channel in view for channel in ('Red','Green','Blue')),
                    'Finder background')
            require(store[app.name]['Iloc'] == (158, 194) and store['Applications']['Iloc'] == (482, 194),
                    'Finder metadata')
        for name in ('.DS_Store', '.background/install.tiff'):
            scan(disk / name)
        require(manifest == audit(disk / app), 'Mounted app differs')
    return scan(dmg)


def build(work, output):
    # Only regular, reviewed files enter the build. In particular, no .env or user cache.
    source = work / 'source'
    for name in Path('RELEASE-FILES.txt').read_text().splitlines():
        p = Path(name)
        require(p.is_file() and p.resolve() == root / p and not p.is_absolute() and '..' not in p.parts
                and p.stat().st_nlink == 1, 'Invalid release input')
        (source / p).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, source / p)
    os.chdir(source)
    (work / 'home').mkdir()
    env = {'PATH': os.environ['PATH'], 'HOME': str(work / 'home'), 'TMPDIR': str(work),
           'LANG': 'en_US.UTF-8', 'npm_config_update_notifier': 'false', 'PYTHONDONTWRITEBYTECODE': '1'}
    run('npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', root / 'tmp/npm-cache',
        *offline, env=env)
    run('npm', 'run', 'build', env=env)
    Path('tmp').mkdir()
    (source / 'tmp/public-inputs').symlink_to(root / 'tmp/public-inputs')
    run(sys.executable, 'macos/inputs.py', '--review-sources', *offline, env=env)
    run(sys.executable, 'macos/native-sources.py', *offline, env=env)
    from toolchain import setup
    setup(env)
    Path('upstream').symlink_to(source / 'tmp/public-inputs')
    run(sys.executable, 'macos/rebuild.py', env=env)
    from companion import collect
    companion = output / 'Resume-Studio-Sources.zip'
    collect(companion)
    shutil.copyfile('tmp/reports/Sources.sha256', companion.with_suffix('.zip.sha256'))
    run('node', 'macos/build.mjs', '--standalone', env=env)
    manifest = audit(app)
    notices = app / 'Contents/Resources/Licenses'
    evidence = output / 'Audit'
    evidence.mkdir()
    for name in ['TeX-packages.csv','TeX-files.csv','Rust.csv','JavaScript.csv','Link-objects.txt',
                 'Node-versions.json','Node-additional.txt','Compiler-notices.txt','Distribution.txt','Sources.sha256']:
        shutil.copyfile(notices / name, evidence / name)
    with (evidence / 'Mach-O.txt').open('w') as f:
        for name in ('ResumeStudio','node','tectonic'):
            binary = app / 'Contents/MacOS' / name
            f.write(name+' arm64 SHA256 '+manifest['MacOS/'+name]+'\n')
            f.flush()
            run('otool','-L',binary,stdout=f)
            run('vtool','-show-build',binary,stdout=f)
    scan(evidence / 'Mach-O.txt')
    (output / 'App-files.json').write_text(json.dumps(manifest, indent=2, sort_keys=True) + '\n')
    dmg = output / 'Resume-Studio.dmg'
    digest = image(work, dmg, manifest)
    (output / 'Resume-Studio.dmg.sha256').write_text(f'{digest}  {dmg.name}\n')
    os.chdir(root)
    print('Local QA only. Distribution on hold.', digest)


if __name__ == '__main__':
    require(sys.platform == 'darwin' and platform.machine() == 'arm64', 'Apple Silicon Mac required')
    require(sp.check_output(['node', '-v']).strip() == b'v22.17.0', 'Use Node 22.17.0')
    for folder in ('tmp', 'tmp/public-inputs', 'tmp/npm-cache', 'release'):
        require(not (root / folder).is_symlink(), 'Build directories may not be symlinks')
    (root / 'release').mkdir(exist_ok=True)
    (root / 'tmp/public-inputs').mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='studio-', dir='/private/tmp') as tmp:
        staging = Path(tmp) / 'candidate'
        staging.mkdir()
        try:
            build(Path(tmp), staging)
            final = root / 'release' / '3.0-build-6'
            if final.exists():
                final = final.with_name(final.name + '-' + Path(tmp).name)
            staging.rename(final)
            print('Local files:', final)
        finally:
            os.chdir(root)
