"""A visible, temporary browser for one explicitly requested YouTube import.

The helper owns the directory. It can finish cleaning up after the window
closes even if the desktop app or engine exits during sign-in.
"""
import os
from contextlib import contextmanager
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


def browser_executable(browser):
    if sys.platform == "win32":
        relative = {
            "firefox": "Mozilla Firefox/firefox.exe",
            "chrome": "Google/Chrome/Application/chrome.exe",
            "edge": "Microsoft/Edge/Application/msedge.exe",
        }[browser]
        candidates = [Path(os.environ[key]) / relative for key in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")
                      if os.environ.get(key)]
    elif sys.platform == "darwin":
        name = {"firefox": "Firefox", "chrome": "Google Chrome", "edge": "Microsoft Edge"}[browser]
        candidates = [base / f"{name}.app/Contents/MacOS/{name if browser != 'firefox' else 'firefox'}"
                      for base in (Path("/Applications"), Path.home() / "Applications")]
    else:
        command = {"firefox": "firefox", "chrome": "google-chrome", "edge": "microsoft-edge"}[browser]
        return shutil.which(command)
    return next((str(path) for path in candidates if path.is_file()), None)


@contextmanager
def temporary_profile():
    directory = tempfile.TemporaryDirectory(prefix="unweave-youtube-")
    try:
        yield Path(directory.name).resolve()
    finally:
        # Browser subprocesses can briefly hold files open on Windows.
        for attempt in range(10):
            try:
                directory.cleanup()
                break
            except OSError:
                if attempt == 9:
                    raise
                time.sleep(.25)


def run_window(browser, control, output):
    executable = browser_executable(browser)
    if not executable:
        return
    with temporary_profile() as root:
        if browser == "firefox":
            profile = root
            args = ["-no-remote", "-profile", str(root)]
        else:
            profile = root / "Default"
            args = [f"--user-data-dir={root}", "--no-first-run", "--disable-background-mode"]
        # Never open a submitted URL or automate the sign-in page.
        result = subprocess.run(
            [executable, *args, "https://www.youtube.com/"], stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if result.returncode or not profile.is_dir() or profile.resolve() != profile:
            return
        # The parent only receives the location of our own new profile.
        print(profile, file=output, flush=True)
        control.read()


if __name__ == "__main__":
    run_window(sys.argv[1], sys.stdin.buffer, sys.stdout)
