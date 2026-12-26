"""Use disposable profiles and a loopback server. No real packages required."""
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import shutil
import subprocess
import sys
from threading import Event, Thread
import time
from zipfile import ZipFile

import pytest

from remove_profile import remove_profile
from utils.download import CHUNK


def test_remove_only_the_current_studio_profile(tmp_path, monkeypatch):
    monkeypatch.setenv('APPDATA', str(tmp_path))
    profile = tmp_path / 'unweave-studio'
    library = profile / 'Library'
    library.mkdir(parents=True)
    (library / 'track.wav').touch()
    (profile / 'Preferences').touch()
    original = tmp_path / 'original.wav'
    original.touch()
    for invalid in (tmp_path, tmp_path / 'other', library, profile / '..'):
        with pytest.raises(ValueError):
            remove_profile(invalid)
    assert (library / 'track.wav').exists()
    remove_profile(profile)
    assert not profile.exists()
    assert original.exists()


def test_refuse_redirected_profile(tmp_path, monkeypatch):
    monkeypatch.setenv('APPDATA', str(tmp_path))
    profile = tmp_path / 'unweave-studio'
    other = tmp_path / 'elsewhere'
    other.mkdir()
    try:
        profile.symlink_to(other, target_is_directory=True)
    except OSError:
        if sys.platform != 'win32':
            raise
        # Junctions need no developer mode on Windows.
        subprocess.run(['powershell.exe', '-NoProfile', '-Command',
                        "New-Item -ItemType Junction -Path 'unweave-studio' -Target 'elsewhere'"],
                       cwd=tmp_path, check=True)
    with pytest.raises(ValueError):
        remove_profile(profile)
    assert other.is_dir()


def test_killed_installer_resumes_verified_download(tmp_path):
    backend = Path(__file__).resolve().parents[1]
    shutil.copy(backend / 'engine.py', tmp_path)
    (tmp_path / 'utils').mkdir()
    shutil.copy(backend / 'utils/download.py', tmp_path / 'utils')
    buf = BytesIO()
    content = b'x' * (CHUNK * 2)
    with ZipFile(buf, 'w') as wheel:
        wheel.writestr('demo/data.bin', content)
    data = buf.getvalue()
    resume = Event()
    requests = []

    class WheelServer(BaseHTTPRequestHandler):
        def do_GET(self):
            offset = self.headers.get('Range')
            requests.append(offset)
            start = int(offset[6:-1]) if offset else 0
            self.send_response(206 if start else 200)
            self.send_header('Content-Length', str(len(data) - start))
            if start:
                self.send_header('Content-Range', f'bytes {start}-{len(data)-1}/{len(data)}')
            self.end_headers()
            if not resume.is_set():
                self.wfile.write(data[:CHUNK])
                resume.wait(20)
            else:
                self.wfile.write(data[start:])

    with ThreadingHTTPServer(('127.0.0.1', 0), WheelServer) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        entry = dict(url=f'http://127.0.0.1:{server.server_port}/demo.whl',
                     size=len(data), unpacked=len(content), sha256=sha256(data).hexdigest())
        lock = json.dumps({'common': [], 'cpu': [entry]}).encode()
        (tmp_path / ('engine-win32-x64.json' if sys.platform == 'win32' else 'native.json')).write_bytes(lock)
        engine = tmp_path / 'engines' / sha256(lock).hexdigest()[:16]
        cmd = [sys.executable, '-I', '-B', str(tmp_path / 'engine.py'), 'install', str(engine.parent), 'cpu']
        partial = engine / 'downloads/demo.whl.part'
        try:
            with subprocess.Popen(cmd) as installer:
                try:
                    until = time.monotonic() + 15
                    while not partial.exists() or partial.stat().st_size < CHUNK:
                        assert installer.poll() is None and time.monotonic() < until
                        time.sleep(.05)
                finally:
                    installer.kill()
                    installer.wait(timeout=5)
            assert not (engine / 'cpu').exists()
            assert partial.stat().st_size == CHUNK
            (engine / 'installing/stale.bin').touch()
            resume.set()
            output = subprocess.check_output(cmd, timeout=20, text=True)
            events = [json.loads(line) for line in output.splitlines()]
            assert any(event.get('verified') == 1 for event in events)
            assert requests == [None, f'bytes={CHUNK}-']
            assert (engine / 'cpu/demo/data.bin').read_bytes() == content
            assert not (engine / 'cpu/stale.bin').exists()
            assert not partial.exists()
        finally:
            resume.set()
            server.shutdown()
