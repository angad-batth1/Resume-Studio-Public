"""Rebuild the offline arm64 Tectonic helper from the adjacent source archives."""
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tarfile
import tomllib

src = Path('upstream').resolve()
work = Path('build').resolve()
prefix = work / 'local'
target = 'aarch64-apple-darwin'
features = ['--no-default-features', '--features', 'external-harfbuzz']
jobs = '8'


def run(*args, cwd=work, **kw):
    sp.run(args, check=True, cwd=cwd, **kw)


def extract(archive, dest):
    if dest.exists():
        raise ValueError('Use an empty build directory')
    dest.mkdir(parents=True)
    with tarfile.open(archive) as t:
        t.extractall(dest, filter='data')
    folder, = dest.iterdir()
    return folder


def native():
    for name in ('icu', 'graphite2', 'libpng', 'freetype', 'harfbuzz'):
        folder = extract(src / (name + '-source.tar.gz'), work / name)
        print('Building', name, flush=True)
        if name == 'icu':
            directory = folder / 'source'
            run('./configure', '--prefix=' + str(prefix), '--enable-static', '--disable-shared',
                '--disable-tests', '--disable-samples', '--disable-extras', '--disable-icuio',
                '--with-data-packaging=static', cwd=directory)
            run('make', '-j' + jobs, cwd=directory)
            run('make', 'install', cwd=directory)
            continue
        if name == 'graphite2':
            # macOS CMake's SONAME expression is invalid for static libraries.
            script = folder / 'src/CMakeLists.txt'
            script.write_text(script.read_text().replace('nolib_test(stdc++ $<TARGET_SONAME_FILE:graphite2>)',
                '# Resume Studio 2026-12-27: omit the shared-only SONAME test in this static build.'))
        options = {
            'graphite2': [],
            'harfbuzz': ['-DHB_HAVE_FREETYPE=ON', '-DHB_HAVE_GRAPHITE2=ON', '-DHB_HAVE_CORETEXT=ON', '-DHB_BUILD_SUBSET=OFF'],
            'libpng': ['-DPNG_SHARED=OFF', '-DPNG_TESTS=OFF', '-DPNG_TOOLS=OFF'],
            'freetype': ['-DFT_DISABLE_' + lib + '=ON' for lib in ['HARFBUZZ','BZIP2','BROTLI','PNG']],
        }
        build = work / (name + '-build')
        run('cmake', '-S', folder, '-B', build, '-DCMAKE_INSTALL_PREFIX=' + str(prefix),
            '-DCMAKE_PREFIX_PATH=' + str(prefix), '-DBUILD_SHARED_LIBS=OFF', '-DCMAKE_BUILD_TYPE=Release',
            '-DCMAKE_OSX_DEPLOYMENT_TARGET=15.0', '-DCMAKE_FIND_USE_PACKAGE_REGISTRY=OFF',
            '-DCMAKE_IGNORE_PREFIX_PATH=/usr/local;/opt/homebrew', *options[name])
        run('cmake', '--build', build, '--target', 'install', '-j', jobs)


def vendor():
    project = extract(src / 'tectonic-source.tar.gz', work / 'engine')
    lock = tomllib.loads((project / 'Cargo.lock').read_text())
    for p in lock['package']:
        if 'checksum' not in p:
            continue
        name = p['name'] + '-' + p['version']
        archive = src / (name + '.crate')
        metadata = Path('resolution') / name / 'Cargo.toml'
        if not archive.exists() and metadata.is_file():
            # Cargo resolves the full upstream lock even for disabled targets.
            # No implementation from these packages was used or is supplied.
            folder = work / 'vendor' / name
            folder.mkdir()
            shutil.copyfile(metadata, folder / 'Cargo.toml')
            (folder / 'src').mkdir()
            (folder / 'src/lib.rs').write_text('compile_error!("Inactive package requested");')
            (folder / '.cargo-checksum.json').write_text(json.dumps({'files': {}, 'package': p['checksum']}))
            continue
        if hashlib.sha256(archive.read_bytes()).hexdigest() != p['checksum']:
            raise ValueError(name)
        folder = extract(archive, work / 'unpack' / name)
        hashes = {str(f.relative_to(folder)): hashlib.sha256(f.read_bytes()).hexdigest()
                  for f in folder.rglob('*') if f.is_file()}
        (folder / '.cargo-checksum.json').write_text(json.dumps({'files': hashes, 'package': p['checksum']}))
        folder.rename(work / 'vendor' / name)
    (work / 'cargo/config.toml').write_text(
        '[source.crates-io]\nreplace-with = "local"\n[source.local]\ndirectory = ' +
        json.dumps(str(work / 'vendor')) + '\n')


def compiler():
    # The SDK supplies libz, but no zlib.pc. Do not consult Homebrew.
    sdk = Path(sp.check_output(['xcrun', '--show-sdk-path'], text=True).strip())
    version = re.search(r'#define ZLIB_VERSION "([^"]+)"', (sdk / 'usr/include/zlib.h').read_text())[1]
    (prefix / 'lib/pkgconfig/zlib.pc').write_text(
        f'Name: zlib\nDescription: Apple SDK zlib\nVersion: {version}\nLibs: -lz\n')

    project, = (work / 'engine').iterdir()
    opts = ['--offline', '--locked', '--target', target, *features]
    with (work / 'tree.txt').open('w') as tree:
        run('cargo', 'tree', '-p', 'tectonic', *opts, '--edges', 'normal,build', '--prefix', 'none',
            '--no-dedupe', '--format', '{p} [{f}]', cwd=project, stdout=tree)
    with (work / 'artifacts.jsonl').open('w') as events:
        run('cargo', 'rustc', '-p', 'tectonic', '--bin', 'tectonic', '--release', '-j', jobs,
            *opts, '--message-format=json-render-diagnostics', '--',
            '-Clink-arg=-Wl,-map,' + str(work / 'link.map'), cwd=project, stdout=events)
    binary = work / 'target' / target / 'release/tectonic'
    run('strip', '-S', '-x', binary, '-o', work / 'tectonic')
    run('codesign', '--force', '--sign', '-', '--options', 'runtime', work / 'tectonic')
    run(work / 'tectonic', '--version')
    run('otool', '-L', work / 'tectonic')


if __name__ == '__main__':
    if len(sys.argv) == 1:
        work.mkdir()
    for sub in ['home', 'cargo', 'vendor', 'temp', 'local']:
        (work / sub).mkdir(exist_ok=True, parents=True)
    programs = [str(Path(shutil.which(p)).parent) for p in ('cargo','rustc','cmake','pkg-config','python3')]
    os.environ.clear()
    os.environ.update(PATH=':'.join(programs + ['/usr/bin','/bin','/usr/sbin','/sbin']),
                      HOME=str(work / 'home'), TMPDIR=str(work / 'temp'), LC_ALL='C',
                      CARGO_HOME=str(work / 'cargo'), CARGO_TARGET_DIR=str(work / 'target'),
                      MACOSX_DEPLOYMENT_TARGET='15.0', CC='clang', CXX='clang++',
                      RUSTFLAGS='--remap-path-prefix=' + str(work) + '=/build',
                      PKG_CONFIG_LIBDIR=str(prefix / 'lib/pkgconfig'),
                      CFLAGS='-O2 -ffile-prefix-map=' + str(work) + '=/build',
                      CXXFLAGS='-O2 -ffile-prefix-map=' + str(work) + '=/build')
    for stage in sys.argv[1:] or ['vendor','native','compiler']:
        {'native':native,'vendor':vendor,'compiler':compiler}[stage]()
