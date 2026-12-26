from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
import yt_dlp

from services.AudioService import AudioService
from services.youtube import youtube_cookie_stream


def test_url_download_uses_configured_uploads_and_javascript_runtime(tmp_path, monkeypatch):
    service = AudioService.__new__(AudioService)
    service.file_service = SimpleNamespace(upload_folder=str(tmp_path))
    output = tmp_path / "song.wav"
    output.write_bytes(b"audio")
    options = {}

    class Downloader:
        def __init__(self, opts):
            options.update(opts)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def extract_info(self, url, download):
            return {"title": "song", "thumbnail": "https://example.com/thumb.jpg"}

        def prepare_filename(self, info):
            return str(tmp_path / "song.webm")

    monkeypatch.setattr(yt_dlp, "YoutubeDL", Downloader)
    result = service.download_url("https://example.com/song", Mock())
    assert result[0] == str(output)
    assert Path(options["outtmpl"]).parent == tmp_path
    assert "node" in options["js_runtimes"]
    assert "deno" in options["js_runtimes"]
    assert "cookiefile" not in options
    assert "cookiesfrombrowser" not in options


def test_youtube_retry_can_complete_with_a_scoped_session(tmp_path, monkeypatch, capsys):
    url = "https://youtu.be/example"
    service = AudioService.__new__(AudioService)
    service.file_service = SimpleNamespace(upload_folder=str(tmp_path))
    stream = youtube_cookie_stream(url, "# HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tTEST\tmock-value")

    def extract(ydl, source, download):
        assert source == url and download
        header = ydl.cookiejar.get_cookie_header("https://www.youtube.com/watch?v=example")
        assert header == "TEST=mock-value"
        ydl.report_warning(header)
        (tmp_path / "song.wav").write_bytes(b"audio")
        return {"id": "example", "title": "song", "ext": "webm"}

    monkeypatch.setattr(yt_dlp.YoutubeDL, "extract_info", extract)
    result = service.download_url(url, Mock(), youtube_cookies=stream)
    assert result == (str(tmp_path / "song.wav"), "song.wav", None, "song")
    assert "mock-value" not in capsys.readouterr().err
    assert list(tmp_path.iterdir()) == [tmp_path / "song.wav"]


def test_dns_error_is_actionable_and_preserves_original_cause(tmp_path, monkeypatch):
    service = AudioService.__new__(AudioService)
    service.file_service = SimpleNamespace(upload_folder=str(tmp_path))
    handler = Mock()
    cause = yt_dlp.utils.DownloadError("Failed to resolve 'cdn.example.com' ([Errno 11001] getaddrinfo failed)")
    downloader = Mock()
    downloader.extract_info.side_effect = cause
    context = Mock()
    context.__enter__ = Mock(return_value=downloader)
    context.__exit__ = Mock(return_value=False)
    monkeypatch.setattr(yt_dlp, "YoutubeDL", lambda options: context)

    with pytest.raises(RuntimeError, match="DNS") as error:
        service.download_url("https://example.com/song", handler)
    assert error.value.__cause__ is cause
    handler.send_error.assert_called_once_with(str(error.value))
