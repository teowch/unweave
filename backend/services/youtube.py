"""YouTube verification for a single link import."""
import io
import os
import re
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from threading import Event, Thread
from typing import NamedTuple
from urllib.parse import parse_qs, urlsplit

from services.import_control import ImportCancelled, checkpoint
from services.youtube_window import browser_executable


BROWSERS = ("firefox", "chrome", "edge")


class BrowserSession(NamedTuple):
    browser: str
    profile: str


class YouTubeVerificationRequired(RuntimeError):
    code = "youtube_verification_required"


def is_youtube_link(url):
    try:
        parsed = urlsplit(url)
        return (
            parsed.scheme in ("http", "https")
            and parsed.username is None
            and parsed.port in (None, 80, 443)
            and parsed.hostname in {
                "youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com",
                "youtu.be", "www.youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com",
            }
        )
    except ValueError:
        return False


def requires_verification(url, detail):
    message = detail.casefold()
    return "sign in to confirm" in message and "not a bot" in message and is_youtube_link(url)


def direct_video_link(url):
    """Only allow single-video imports to use an interactive sign-in."""
    if not is_youtube_link(url):
        return None
    parsed = urlsplit(url)
    parts = parsed.path.strip("/").split("/")
    if parsed.hostname in ("youtu.be", "www.youtu.be") and len(parts) == 1:
        video_id = parts[0]
    elif parts == ["watch"]:
        video_id = parse_qs(parsed.query).get("v", [""])[0]
    elif len(parts) == 2 and parts[0] in ("embed", "shorts", "live"):
        video_id = parts[1]
    else:
        return None
    if re.fullmatch(r"[a-zA-Z0-9_-]{11}", video_id):
        return "https://www.youtube.com/watch?v=" + video_id


@contextmanager
def sign_in_window(browser, project_id):
    """Wait for a real browser to exit. Closing the pipe releases its profile."""
    if browser not in BROWSERS or not browser_executable(browser):
        raise YouTubeVerificationRequired("This browser is unavailable. Choose another browser or an audio file.")
    env = {key: value for key, value in os.environ.items() if not key.startswith("UNWEAVE_")}
    try:
        child = subprocess.Popen(
            [sys.executable, "-I", "-B", "-X", "utf8", str(Path(__file__).with_name("youtube_window.py")), browser],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env=env, encoding="utf-8", creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except OSError:
        raise YouTubeVerificationRequired("Could not open the sign-in window. Try another browser.") from None

    ready = Event()
    profile = ""

    def wait_for_window():
        nonlocal profile
        try:
            with child.stdout:
                profile = child.stdout.readline().rstrip("\r\n")
        finally:
            ready.set()
            child.wait()

    waiter = Thread(target=wait_for_window, daemon=True)
    waiter.start()
    try:
        try:
            while not ready.wait(.25):
                checkpoint(project_id)
            checkpoint(project_id)
        except ImportCancelled:
            raise ImportCancelled("Sign-in cancelled. Close the temporary browser window to remove its profile.") from None
        if not Path(profile).is_absolute():
            raise YouTubeVerificationRequired("The browser did not finish sign-in. Try again or use an audio file.")
        yield BrowserSession(browser, profile)
    finally:
        child.stdin.close()
        if ready.is_set():
            waiter.join(5)


def youtube_cookie_stream(url, contents):
    """Validate before yt-dlp sees the file. Its parser can log malformed lines."""
    if not is_youtube_link(url):
        raise ValueError("YouTube cookies can only be used with a YouTube link.")
    invalid = "Choose a YouTube cookies.txt file in Netscape format."
    if not isinstance(contents, str) or not 0 < len(contents) <= 128 * 1024:
        raise ValueError(invalid)
    lines = contents.splitlines()
    if lines[0] not in ("# Netscape HTTP Cookie File", "# HTTP Cookie File"):
        raise ValueError(invalid)

    entries = []
    for line in lines[1:]:
        line = line.removeprefix("#HttpOnly_")
        if not line or line.startswith("#"):
            continue
        fields = line.split("\t")
        if len(fields) != 7:
            raise ValueError(invalid)
        domain, subdomains, path, secure, expires, name, value = fields
        if (not re.fullmatch(r"\.?(?:[a-z0-9-]+\.)*youtube\.com", domain)
                or subdomains != ("TRUE" if domain.startswith(".") else "FALSE")
                or not path.startswith("/") or secure not in ("TRUE", "FALSE")
                or not re.fullmatch(r"[0-9]{0,12}", expires)
                or not name or not all(field.isprintable() for field in fields)):
            raise ValueError(invalid)
        expires_at = int(expires or 0)
        if expires_at and expires_at <= time.time():
            continue
        # Keep the original domain and path restrictions. Only send over HTTPS.
        entries.append("\t".join((domain, subdomains, path, "TRUE", expires, name, value)))
    if not entries:
        raise ValueError("No current YouTube cookies found. Choose a fresh cookies.txt file.")
    # yt-dlp saves its updated jar on close. Never give it a filesystem path.
    return io.StringIO("# Netscape HTTP Cookie File\n" + "\n".join(entries) + "\n")
