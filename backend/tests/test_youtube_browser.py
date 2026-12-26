"""Exercise the desktop handoff with a synthetic browser and no network access."""
from concurrent.futures import ThreadPoolExecutor
from io import StringIO
from pathlib import Path
import subprocess
import time
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock

import pytest
import yt_dlp
from yt_dlp.cookies import YoutubeDLCookieJar

from routes import audio_routes
from services import youtube
from services.AudioService import AudioService
from test_processing_jobs import _create_audio_route_client, _create_repository
from test_recovery_execution import execution_context  # noqa: F401


DESKTOP = {"X-Unweave-Desktop": "test-launch"}
BODY = {"temp_project_id": "sample", "modules": ["htdemucs_6s"], "youtube_browser": "chrome",
        "url": "https://youtu.be/example1234?si=discard&list=ignored"}


@pytest.fixture
def desktop(library_root, tmp_path, monkeypatch):
    monkeypatch.delenv("ELECTRON_MODE", raising=False)
    monkeypatch.setenv("UNWEAVE_DESKTOP_TOKEN", "test-launch")
    client = _create_audio_route_client(library_root, tmp_path, monkeypatch, _create_repository(library_root))
    service = AudioService.__new__(AudioService)
    service.project_service = audio_routes.project_service
    service.file_service = audio_routes.file_service
    monkeypatch.setattr(audio_routes, "audio_service", service)
    monkeypatch.setattr(audio_routes, "browser_executable", lambda name: name != "edge")
    monkeypatch.setattr(youtube, "browser_executable", lambda name: name != "edge")
    return client, service


def test_only_desktop_can_request_a_new_profile_for_a_video(desktop, monkeypatch):
    client, service = desktop
    service.process_url = Mock()
    for headers in ({}, {"X-Unweave-Desktop": "wrong"}):
        assert client.post("/api/process-url", json=BODY, headers=headers).status_code == 403
    for change in ({"youtube_browser": ["chrome"]}, {"youtube_browser": "chrome:Default"},
                   {"youtube_browser": "../other"}, {"youtube_cookies": "test"},
                   {"url": "https://www.youtube.com/redirect?q=example"},
                   {"url": "https://youtube.com.example.com/watch?v=example1234"}):
        response = client.post("/api/process-url", json={**BODY, **change}, headers=DESKTOP)
        assert response.status_code == 400
    service.process_url.assert_not_called()
    monkeypatch.setenv("ELECTRON_MODE", "1")
    monkeypatch.setenv("UNWEAVE_SESSION", "packaged")
    assert client.post("/api/process-url", json=BODY, headers=DESKTOP).status_code == 403
    service.process_url.side_effect = youtube.YouTubeVerificationRequired("Sign in")
    response = client.post("/api/process-url", json=BODY, headers={"X-Unweave-Desktop": "packaged"})
    assert response.status_code == 422
    assert response.get_json()["youtube_browsers"] == ["firefox", "chrome"]
    assert service.process_url.call_args.args[1] == "https://www.youtube.com/watch?v=example1234"


# Run the real helper and cleanup code in a separate interpreter. Replace only
# browser discovery and launch, so the test cannot open any installed browser.
FAKE_WINDOW = """
import os, runpy, subprocess, sys, tempfile, time
from pathlib import Path
from types import SimpleNamespace
assert 'UNWEAVE_DESKTOP_TOKEN' not in os.environ
directory = Path(sys.argv[3])
tempfile.tempdir = str(directory)
run = runpy.run_path(sys.argv[1])['run_window']
run.__globals__['browser_executable'] = lambda name: 'synthetic-browser'
def fake(args, **kwargs):
    assert args[0] == 'synthetic-browser' and args[-1] == 'https://www.youtube.com/'
    if sys.argv[2] == 'firefox':
        profile = Path(args[args.index('-profile') + 1])
    else:
        profile = Path(args[1].split('=', 1)[1]) / 'Default'
        profile.mkdir()
    assert profile.is_relative_to(directory.resolve()) and not list(profile.iterdir())
    (directory / 'opened').write_text(str(profile), encoding='utf8')
    for _ in range(500):
        if (directory / 'closed').exists():
            break
        time.sleep(.02)
    return SimpleNamespace(returncode=0)
subprocess.run = fake
run(sys.argv[2], sys.stdin.buffer, sys.stdout)
"""


@pytest.fixture
def window(monkeypatch, tmp_path):
    spawn = subprocess.Popen
    children = []

    def synthetic(args, **kwargs):
        child = spawn([*args[:-2], "-c", FAKE_WINDOW, *args[-2:], str(tmp_path)], **kwargs)
        children.append(child)
        return child

    monkeypatch.setattr(youtube, "subprocess", SimpleNamespace(
        Popen=synthetic, PIPE=subprocess.PIPE, DEVNULL=subprocess.DEVNULL,
        CREATE_NO_WINDOW=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ))
    yield tmp_path
    (tmp_path / "closed").touch()
    for child in children:
        assert child.wait(timeout=5) == 0
    assert not list(tmp_path.glob("unweave-youtube-*"))


@pytest.mark.parametrize("browser", ["chrome", "firefox", "edge"])
def test_scoped_profile_removed_on_download_failure(desktop, window, browser, monkeypatch, capsys):
    client, service = desktop
    monkeypatch.setattr(youtube, "browser_executable", lambda name: True)
    (window / "closed").touch()
    ydl = MagicMock()
    ydl.__enter__.return_value = ydl
    ydl.cookiejar.__iter__.return_value = iter([Mock(domain=".youtube.com"), Mock(domain=".other.test")])
    ydl.cookiejar.__len__.return_value = 1
    ydl.extract_info.side_effect = RuntimeError("private diagnostic")
    factory = Mock(return_value=ydl)
    monkeypatch.setattr(yt_dlp, "YoutubeDL", factory)
    response = client.post("/api/process-url", json={**BODY, "youtube_browser": browser}, headers=DESKTOP)
    assert response.status_code == 422
    profile = (window / "opened").read_text(encoding="utf8")
    options = factory.call_args.args[0]
    assert options["cookiesfrombrowser"] == (browser, profile)
    assert "cookiefile" not in options
    ydl.cookiejar.clear.assert_called_once_with(".other.test")
    ydl.extract_info.assert_called_once_with("https://www.youtube.com/watch?v=example1234", download=True)
    assert not Path(profile).exists()
    snapshot = service.project_service.list_processing_jobs_for_project(response.get_json()["project_id"])
    diagnostics = capsys.readouterr()
    for sensitive in (profile, "private diagnostic", "test-launch"):
        assert sensitive not in str(snapshot) + response.text + diagnostics.err + diagnostics.out
    assert client.get("/api/active").get_json()["active_job"] is None


def test_one_time_session_removed_before_separation(execution_context, window, monkeypatch):
    service, projects, _, calls = execution_context
    (window / "closed").touch()
    monkeypatch.setattr(youtube, "browser_executable", lambda name: True)

    def synthetic_jar(browser, profile, *args, **kwargs):
        assert browser == "firefox" and profile == (window / "opened").read_text(encoding="utf8")
        jar = YoutubeDLCookieJar()
        jar.load(StringIO("# HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tTEST\tmock-value\n"
                          ".example.org\tTRUE\t/\tTRUE\t0\tOTHER\tignored\n"))
        return jar

    def synthetic_import(ydl, url, download):
        assert ydl.cookiejar.get_cookie_header(url) == "TEST=mock-value"
        assert ydl.cookiejar.get_cookie_header("https://example.org/") is None
        (Path(service.file_service.upload_folder) / "test.wav").write_bytes(b"test")
        return {"id": "example1234", "title": "test", "ext": "webm"}

    separate = service.process_separation

    def check_cleanup(*args, **kwargs):
        assert not list(window.glob("unweave-youtube-*"))
        return separate(*args, **kwargs)

    monkeypatch.setattr(yt_dlp.cookies, "extract_cookies_from_browser", synthetic_jar)
    monkeypatch.setattr(yt_dlp.YoutubeDL, "extract_info", synthetic_import)
    monkeypatch.setattr(service, "process_separation", check_cleanup)
    service.process_url("retry-test", youtube.direct_video_link(BODY["url"]), ["vocal_instrumental"], Mock(),
                        youtube_browser="firefox")
    assert calls == ["vocal_instrumental"]
    snapshot = projects.list_processing_jobs_for_project("retry-test")[0]
    assert snapshot["job"]["state"] == "completed"
    assert "mock-value" not in str(snapshot)


def test_cancel_while_browser_open_releases_queue_and_skips_download(desktop, window):
    client, service = desktop
    service.download_url = Mock()
    with ThreadPoolExecutor(max_workers=1) as pool:
        response = pool.submit(client.post, "/api/process-url", json=BODY, headers=DESKTOP)
        try:
            until = time.monotonic() + 5
            while not (window / "opened").exists():
                assert time.monotonic() < until and not response.done()
                time.sleep(.02)
            with client.application.test_client() as other:
                active = other.get("/api/active").get_json()["active_job"]
                assert active["waiting_for_sign_in"] and active["can_cancel"]
                assert other.post(f"/api/processing/{active['job']['id']}/cancel").status_code == 202
            result = response.result(timeout=4)
            assert result.status_code == 409 and result.get_json()["cancelled"]
            assert service.sign_in_job is None
            assert client.get("/api/active").get_json()["active_job"] is None
            service.download_url.assert_not_called()
        finally:
            (window / "closed").touch()
