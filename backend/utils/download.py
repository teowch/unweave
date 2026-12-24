"""Resumable, bounded downloads for pinned engine wheels and model files."""
import hashlib
import os
from pathlib import Path
import time
from urllib.request import Request, urlopen

CHUNK = 1024 * 1024


def matches(path, size, sha256):
    if not path.is_file() or path.stat().st_size != size:
        return False
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(CHUNK), b''):
            digest.update(chunk)
    return digest.hexdigest() == sha256


def fetch(url, path, size, sha256, progress=lambda _: None):
    """Keep partial data across restarts. Never expose it to importers/loaders."""
    path = Path(path)
    if matches(path, size, sha256):
        progress(size)
        return
    part = path.with_name(path.name + '.part')
    for attempt in range(3):
        try:
            offset = part.stat().st_size if part.exists() else 0
            if offset > size:
                part.unlink()
                offset = 0
            if offset < size:
                headers = {'Range': f'bytes={offset}-'} if offset else {}
                with urlopen(Request(url, headers=headers), timeout=45) as response:
                    if response.status == 200:
                        offset = 0  # server ignored Range
                    elif response.status != 206 or not response.headers.get('Content-Range', '').startswith(f'bytes {offset}-'):
                        raise OSError('Invalid response to download request')
                    with part.open('ab' if offset else 'wb') as stream:
                        while chunk := response.read(CHUNK):
                            offset += len(chunk)
                            if offset > size:
                                raise OSError('Download exceeds expected size')
                            stream.write(chunk)
                            progress(offset)
            if offset < size:
                raise OSError('Incomplete download')
            if not matches(part, size, sha256):
                part.unlink()
                raise OSError('SHA-256 verification failed')
            os.replace(part, path)
            return
        except OSError as exc:
            if getattr(exc, 'code', None) == 416:
                part.unlink(missing_ok=True)
            if attempt == 2 or getattr(exc, 'code', None) in (403, 404) or exc.errno == 28:
                raise RuntimeError(f'Could not download {path.name}. {exc}') from exc
            time.sleep(2 ** attempt)
