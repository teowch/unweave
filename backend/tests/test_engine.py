from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from modules import MODULE_REGISTRY, load_model_data
from utils import download
from utils.hardware import verify_device


URL = "https://example.invalid/test.whl"
DATA = b"test package"
DIGEST = sha256(DATA).hexdigest()


def response(body, status=200, offset=0):
    stream = BytesIO(body)
    stream.status = status
    stream.headers = {"Content-Range": f"bytes {offset}-{len(DATA)-1}/{len(DATA)}"}
    return stream


@pytest.mark.parametrize("resume", [True, False])
def test_resume_or_restart_if_range_ignored(tmp_path, monkeypatch, resume):
    path = tmp_path / 'test.whl'
    (tmp_path / 'test.whl.part').write_bytes(DATA[:4])
    request = Mock(return_value=response(DATA[4:], 206, 4) if resume else response(DATA))
    monkeypatch.setattr(download, "urlopen", request)
    download.fetch(URL, path, len(DATA), DIGEST)
    assert request.call_args.args[0].headers["Range"] == "bytes=4-"
    assert path.read_bytes() == DATA
    download.fetch(URL, path, len(DATA), DIGEST)
    request.assert_called_once()


def test_corruption_never_replaces_the_previous_file(tmp_path, monkeypatch):
    path = tmp_path / "model.th"
    path.write_bytes(b'previous')
    monkeypatch.setattr(download.time, "sleep", lambda _: None)
    monkeypatch.setattr(download, "urlopen", lambda *args, **kwargs: response(b'X' * len(DATA)))
    with pytest.raises(RuntimeError, match="verification failed"):
        download.fetch(URL, path, len(DATA), DIGEST)
    assert path.read_bytes() == b'previous'
    assert not (tmp_path / "model.th.part").exists()


def test_every_model_file_is_pinned():
    manifest = json.loads((Path(__file__).parents[1] / 'model-lock.json').read_text())
    catalog = load_model_data()
    files = {item.rsplit('/', 1)[-1] for module in MODULE_REGISTRY.values()
             for item in catalog[module['model']]['download_files']}
    assert set(manifest) == files
    for entry in manifest.values():
        assert entry['url'].startswith("https://")
        assert len(bytes.fromhex(entry['sha256'])) == 32
        assert entry['size'] > 0


def test_requested_cuda_cannot_pass_on_cpu():
    import torch
    assert verify_device(torch.device("cpu"), "cpu") == "CPU"
    with pytest.raises(RuntimeError, match="CUDA is unavailable"):
        verify_device(torch.device("cpu"), "cuda")


@pytest.mark.parametrize("device,hip,expected", [
    ("mps", None, "MPS"), ("cuda", "7.1", "ROCm"), ("cuda", None, "CUDA"),
])
def test_provider_is_the_device_actually_exercised(monkeypatch, device, hip, expected):
    import torch
    target = SimpleNamespace(type=device)
    sample = torch.ones(8, 8)
    fake = Mock(return_value=sample)
    monkeypatch.setattr(torch.version, "hip", hip)
    monkeypatch.setattr(torch, "ones", fake)
    assert verify_device(target) == expected
    fake.assert_called_once_with((8, 8), device=target)
