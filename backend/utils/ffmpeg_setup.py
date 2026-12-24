import os
import sys
import platform
import shutil
from pathlib import Path

def _get_platform_dir() -> str:
    """Get the platform-specific directory name for ffmpeg binaries."""
    system = platform.system()
    machine = platform.machine().lower()
    
    if system == "Windows":
        return "win32"
    elif system == "Darwin":
        if machine == "arm64":
            return "darwin_arm64"
        return "darwin"
    else:  # Linux
        if machine in ("aarch64", "arm64"):
            return "linux_arm64"
        return "linux"

def _bundle_dir() -> Path:
    """Get the base directory for ffmpeg binaries."""
    if os.environ.get("UNWEAVE_FFMPEG"):
        return Path(os.environ["UNWEAVE_FFMPEG"])
    # PyInstaller onefile: extracts to sys._MEIPASS
    if hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)  # type: ignore[attr-defined]
    # PyInstaller onedir: next to executable
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    # Development mode: use vendor directory
    project_root = Path(__file__).resolve().parent.parent
    return project_root / "vendor" / "ffmpeg" / _get_platform_dir()

def ffmpeg_paths() -> tuple[str, str]:
    """Get paths to ffmpeg and ffprobe executables."""
    base = _bundle_dir()
    
    # In bundled mode, binaries are in 'ffmpeg' subfolder
    if hasattr(sys, "_MEIPASS") or getattr(sys, "frozen", False):
        base = base / "ffmpeg"
    
    if platform.system() == "Windows":
        ffmpeg = base / "ffmpeg.exe"
        ffprobe = base / "ffprobe.exe"
    else:
        ffmpeg = base / "ffmpeg"
        ffprobe = base / "ffprobe"
    if not ffmpeg.exists() or not ffprobe.exists():
        if not os.environ.get("UNWEAVE_FFMPEG"):
            tool = shutil.which("ffmpeg")
            probe = shutil.which("ffprobe")
            if tool and probe:
                return tool, probe
        raise FileNotFoundError(f"ffmpeg/ffprobe not found in: {base}")

    return str(ffmpeg), str(ffprobe)

