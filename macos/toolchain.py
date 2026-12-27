"""Install pinned build tools only inside a fresh, disposable work directory."""
from pathlib import Path
import os
import subprocess as sp
import concurrent.futures
from inputs import cache, obtain

rust = 'https://static.rust-lang.org/dist/2026-03-05/'
tools = [
    (rust, 'cargo-1.94.0-aarch64-apple-darwin.tar.xz', '7497ab873993cf38b806548c85bf818ffd71d1c3cf77b5bb4c3d3f1769588a08'),
    (rust, 'rustc-1.94.0-aarch64-apple-darwin.tar.xz', '6ba00a4f486af11826335cd7fe405592d959f50afb9489176fc1463cbe75dbf2'),
    (rust, 'rust-std-1.94.0-aarch64-apple-darwin.tar.xz', 'd3293668128b0a7838ef2544ae341eadd4437460ca22098af723349885a10ba2'),
    (rust, 'rust-src-1.94.0.tar.xz', '9412e2f7ad3aac30ad895006d5ef4ce05d044fed48141a41472936d1e1f63cb7'),
    ('https://files.pythonhosted.org/packages/7f/09/516b0d709672bc430eb13278f0316acd34869269447744f5d136daeef689/',
     'cmake-3.31.6-py3-none-macosx_10_10_universal2.whl','da9d4fd9abd571fd016ddb27da0428b10277010b23bb21e3678f8b9e96e1686e'),
    ('https://distfiles.ariadne.space/pkgconf/pkgconf-2.3.0.tar.xz','pkgconf.tar.xz',
     '3a9080ac51d03615e7c1910a0a2a8df08424892b5f13b0628a204d3fcce0ea8b'),
]


def setup(env):
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(obtain, tools))
    dest = Path('tools').absolute()
    dest.mkdir()
    prefix = dest / 'local'
    def run(*cmd, cwd=dest):
        sp.run(cmd, cwd=cwd, env=env, check=True, stdout=sp.DEVNULL)
    for _, name, _ in tools:
        path = cache.absolute() / name
        if name.endswith('.whl'):
            run('unzip', '-q', path)
        elif not name.startswith('rust-src'):
            run('tar', 'xf', path)
            if name.startswith('pkgconf'):
                source = dest / 'pkgconf-2.3.0'
                run('./configure', '--prefix=' + str(prefix), '--enable-static', '--disable-shared', cwd=source)
                run('make', '-j6', 'install', cwd=source)
                (prefix / 'bin/pkg-config').symlink_to('pkgconf')
            else:
                run('bash', dest / name.removesuffix('.tar.xz') / 'install.sh',
                    '--prefix=' + str(prefix), '--disable-ldconfig')
    env['PATH'] = f"{prefix}/bin:{dest}/cmake/data/bin:" + env['PATH']
