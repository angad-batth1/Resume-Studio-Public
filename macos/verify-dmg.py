"""Test the bytes copied from a local DMG without installing into Applications."""
import http.client
import hashlib
from zipfile import ZipFile
import json
from pathlib import Path
import selectors
import shutil
import socket
import subprocess as sp
import sys
import tempfile
import time
import uuid

from audit import audit, require, scan
from package import app, mount

profile = '''(version 1)
(allow default)
(deny network-outbound (remote ip "*:*"))
(allow network-outbound (remote ip "localhost:*"))
(deny file-read* file-write* (subpath "/Users"))
'''


def launch(executable, home, **options):
    env = dict(HOME=str(home), CFFIXED_USER_HOME=str(home), TMPDIR=str(home), PATH='/usr/bin:/bin')
    return sp.Popen(['sandbox-exec', '-p', profile, *executable], cwd=options.pop('cwd', home),
                    env={**env, **options}, stdout=sp.PIPE, stdin=sp.PIPE)


def verify(work):
    home = work / 'clean'
    (home / 'Library').mkdir(parents=True)
    contents = work / app / 'Contents'
    resources = contents / 'Resources'
    support = home / 'Library/Application Support/Resume Studio Public'
    data = support / 'data'
    runtime = support.parent / 'Resume Studio Public Runtime/7'
    cache = runtime / 'downloads'
    cache.mkdir(parents=True)
    plan = json.loads((resources/'runtime.json').read_bytes())
    for url, digest in plan['archives'].values():
        shutil.copyfile(Path('tmp/public-inputs') / Path(url).name, cache / Path(url).name)
    def setup(action):
        proc = launch([contents/'MacOS/node', resources/'setup.mjs', action, runtime], home)
        proc.communicate(timeout=90)
        return proc.returncode
    require(setup('check') != 0 and setup('install') == 0 and setup('check') == 0, 'Setup')
    engine = runtime/'current/tectonic'
    tex = runtime/'current/TeX'
    original_bytes = engine.read_bytes()
    engine.write_bytes(b'corrupt')
    require(setup('check') != 0, 'Accepted altered compiler')
    engine.write_bytes(original_bytes)
    require(setup('check') == 0, 'Restore')
    print('Cached setup and integrity checks passed', flush=True)
    with socket.socket() as check:
        check.bind(('127.0.0.1', 4187))
    gui = launch([contents / 'MacOS/ResumeStudio'], home)
    try:
        for _ in range(100):
            require(gui.poll() is None, 'Launcher exited early')
            if list(data.glob('thumbnails/*.png')):
                break
            time.sleep(.5)
        else:
            raise TimeoutError('No cold-start thumbnail')
        state = json.loads((data / 'studio.json').read_text())
        require(len(state['docs']) == 1 and state['docs'][0]['name']['text'] == '', 'First run')
        print('Native first launch and offline thumbnail passed', flush=True)
    finally:
        if gui.poll() is None:
            gui.terminate()
        gui.wait(10)
    with socket.socket() as check:
        check.bind(('127.0.0.1', 0))
        port = check.getsockname()[1]

    def request(path, obj=None, **headers):
        connection = http.client.HTTPConnection('127.0.0.1', port, timeout=30)
        headers['Content-Type'] = 'application/json'
        if token:
            headers['Cookie'] = 'studio=' + token
        connection.request('GET' if obj is None else 'POST', path,
                           None if obj is None else json.dumps(obj), headers)
        response = connection.getresponse()
        payload = response.read()
        connection.close()
        require(response.status == 200, 'Unexpected response for ' + path)
        return payload

    for edit in [True, False]:
        server = launch([contents / 'MacOS/node', resources / 'backend/service.mjs'], home,
                        cwd=resources, PORT=str(port), STUDIO_DATA=str(data), STUDIO_DIST=str(resources / 'dist'),
                        STUDIO_REQUIRE_LIBRARY='1', STUDIO_TECTONIC=str(engine), STUDIO_TEX_BUNDLE=str(tex), TECTONIC_CACHE_DIR=str(home / 'second-cold-cache'))
        try:
            with selectors.DefaultSelector() as selector:
                selector.register(server.stdout, selectors.EVENT_READ)
                require(selector.select(15), 'Service did not start')
            token = server.stdout.readline().decode().strip()
            require(len(token) == 64, 'Service failed')
            library = json.loads(request('/api/library'))
            doc, = library['docs']
            if edit:
                doc['name']['text'] = 'Aster Finch'
                # Upgrade an existing version-2 document with legacy skill entries.
                section = next(s for s in doc['sections'] if s['kind'] == 'skill')
                require('layout' not in section, 'Unexpected legacy layout')
                section['layout'] = dict(columns=2, left=55)
                for side, label, value in [('left', 'Languages', 'Python'), ('right', 'Tools', 'Git')]:
                    row = json.loads(json.dumps(section['entries'][0]))
                    row.update(id=str(uuid.uuid4()), column=side)
                    for field in row['fields']:
                        field['id'] = str(uuid.uuid4())
                    row['fields'][0]['text'] = label
                    row['fields'][1]['text'] = value
                    if side == 'left':
                        section['entries'] = []
                    section['entries'].append(row)
                request('/api/library', library)
            else:
                require(doc['name']['text'] == 'Aster Finch', 'Edit missing after restart')
                require(section == next(s for s in doc['sections'] if s['kind'] == 'skill'),
                        'Skills changed after restart')
                pdf = request('/api/pdf', doc)
                require(pdf.startswith(b'%PDF-') and b'%%EOF' in pdf[-50:], 'Invalid PDF')
                path = home / 'test.pdf'
                path.write_bytes(pdf)
                scan(path)
                sp.run(['sips', '-s', 'format', 'png', path, '--out', home / 'test.png'],
                             check=True, capture_output=True)
                require((home / 'test.png').stat().st_size > 1000, 'PDF did not render')
        finally:
            server.stdin.close()
            require(server.wait(10) == 0, 'Unclean server exit')
    print('Bundled service edit, restart, PDF export and render passed')

    # A damaged existing profile must not be silently seeded with the sample.
    original = data / 'studio.json'
    saved = home / 'saved-test-library.json'
    original.rename(saved)
    gui = launch([contents / 'MacOS/ResumeStudio'], home)
    try:
        time.sleep(5)
        require(gui.poll() is None and not original.exists(), 'Missing library was silently replaced or GUI exited')
        print('Missing library was preserved without reseeding')
    finally:
        if gui.poll() is None:
            gui.terminate()
        gui.wait(10)


if __name__ == '__main__':
    dmg = Path(sys.argv[1]).resolve()
    require(scan(dmg) == dmg.with_suffix('.dmg.sha256').read_text().split()[0], 'DMG checksum')
    with tempfile.TemporaryDirectory(dir='/private/tmp') as tmp:
        work = Path(tmp)
        with mount(dmg, work / 'volume', True) as disk:
            require(audit(disk / app) == json.loads((dmg.parent / 'App-files.json').read_text()), 'File manifest')
            shutil.copytree(disk / app, work / app)
        notice = work / app / 'Contents/Resources/Licenses/Sources.sha256'
        sources = dmg.with_name('Resume-Studio-Sources.zip')
        expected = hashlib.sha256(sources.read_bytes()).hexdigest()+'  '+sources.name+'\n'
        require(notice.read_text() == sources.with_suffix('.zip.sha256').read_text() == expected, 'Source binding')
        with ZipFile(sources) as z:
            entries = z.read('SHA256SUMS').decode().splitlines()
            require(len(set(z.namelist())) == len(z.namelist()) == len(entries)+1, 'Archive inventory')
            for line in entries:
                checksum, path = line.split('  ',1)
                require(hashlib.sha256(z.read(path)).hexdigest() == checksum, 'Source checksum')
            for path in z.namelist():
                if path.startswith('reports/'):
                    require(z.read(path) == (notice.parent / Path(path).name).read_bytes(), 'Report mismatch')
        print('Source companion and embedded reports matched')
        sp.run(['codesign', '--verify', '--deep', '--strict', work / app], check=True)
        verify(work)
