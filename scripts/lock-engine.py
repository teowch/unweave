"""Maintainer tool. Resolve on Windows x64 in the pinned standalone Python."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "dist-electron" / "work"
WHEELS = WORK / "wheels"
TORCH = {"torch": "2.10.0", "torchvision": "0.25.0", "torchaudio": "2.10.0"}


def pytorch(name, variant):
    index = f"https://download.pytorch.org/whl/{variant}/{name}/"
    with urlopen(index, timeout=60) as response:
        links = re.findall('href="([^"]+)"', response.read().decode())
    suffix = f"/{name}-{TORCH[name]}+{variant}-cp312-cp312-win_amd64.whl"
    return next(link for link in links if unquote(link.split('#')[0]).endswith(suffix))


def inspect_wheel(link):
    url, expected = link.split("#sha256=")
    path = WHEELS / unquote(urlsplit(url).path.split("/")[-1])
    if not path.exists():
        subprocess.run(["curl.exe", "-fsSL", "--retry", "3", "-C", "-", "-o", str(path)+".part", url], check=True)
        Path(str(path)+".part").replace(path)
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != expected:
        raise ValueError(f"Invalid hash for {path.name}")
    with zipfile.ZipFile(path) as wheel:
        unpacked = sum(entry.file_size for entry in wheel.infolist())
    return dict(url=url, sha256=digest, size=path.stat().st_size, unpacked=unpacked)


if __name__ == "__main__":
    WHEELS.mkdir(exist_ok=True, parents=True)
    report = WORK / "resolution.json"
    cpu = [pytorch(name, "cpu") for name in TORCH]
    subprocess.run([
        sys.executable, "-m", "pip", "--isolated", "install", "--ignore-installed",
        "--only-binary=:all:", "--dry-run", "--report", str(report),
        *cpu, "flask>=3,<4", "flask-cors>=4,<7", "audio-separator==0.41.1",
        "onnxruntime==1.23.2", "numpy==2.2.6", "soundfile==0.13.1", "librosa==0.11.0",
        "yt-dlp[default]>=2026.8.19", "setuptools<81",
    ], check=True)
    common = []
    for item in json.loads(report.read_text(encoding="utf8"))["install"]:
        if item["metadata"]["name"].lower() not in TORCH:
            source = item["download_info"]
            common.append(source["url"] + "#sha256=" + source["archive_info"]["hashes"]["sha256"])
    lock = {}
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        for kind, links in [("common", sorted(common)), ("cpu", cpu), ("cuda", [pytorch(n, "cu128") for n in TORCH])]:
            lock[kind] = list(pool.map(inspect_wheel, links))
            print(kind, sum(entry['size'] for entry in lock[kind]))
    lock["common"].append(dict(
        url="https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip",
        sha256="b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd",
        size=119467219, unpacked=220965888,
    ))
    (ROOT / "backend" / "engine-win32-x64.json").write_text(
        json.dumps(lock, indent=2) + "\n", encoding="utf8", newline="\n")
