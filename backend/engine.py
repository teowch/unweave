"""Run with the bundled isolated interpreter, before importing any dependencies."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import sys
import time
from urllib.parse import unquote, urlsplit
import zipfile

BACKEND = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND))
from utils.download import fetch

LOCK = (BACKEND / ("engine-win32-x64.json" if sys.platform == "win32" else "native.json")).read_bytes()
PACKAGES = json.loads(LOCK)
VERSION = hashlib.sha256(LOCK).hexdigest()[:16]


def notify(step, detail, progress, **info):
    print(json.dumps(dict(step=step, detail=detail, progress=round(progress), **info)), flush=True)


def plan(folder, device):
    return [(folder / kind, PACKAGES[kind]) for kind in ('common', device) if not (folder / kind).is_dir()]


def sizes(pending):
    wheels = [entry for _, entries in pending for entry in entries]
    return sum(item['size'] for item in wheels), sum(item['unpacked'] for item in wheels)


def extract(path, staging, progress):
    # The lock contains importable Windows wheels only. We don't run scripts or
    # install commands, man pages or other non-library wheel data.
    with zipfile.ZipFile(path) as archive:
        written = 0
        for member in archive.infolist():
            root, _, relative = member.filename.partition('/')
            if path.suffix == '.zip' and relative not in ('bin/ffmpeg.exe', 'bin/ffprobe.exe'):
                continue
            if root.endswith('.data'):
                if relative.startswith(('purelib/', 'platlib/')):
                    raise ValueError(f'Unsupported wheel layout in {path.name}')
                continue
            archive.extract(member, staging)
            written += member.file_size
            progress(written)


def install(folder, device):
    folder.mkdir(parents=True, exist_ok=True)
    cache = folder / 'downloads'
    cache.mkdir(exist_ok=True)
    pending = plan(folder, device)
    total, unpacked = sizes(pending)
    staging = folder / 'installing'
    if staging.exists():
        shutil.rmtree(staging)
    cached = 0
    for _, items in pending:
        for item in items:
            name = unquote(urlsplit(item['url']).path.split('/')[-1])
            for local in (cache / name, cache / (name + '.part')):
                if local.is_file() and local.stat().st_size <= item['size']:
                    cached += local.stat().st_size
                    break
    needed = max(total - cached, 0) + unpacked + 512_000_000
    if shutil.disk_usage(folder).free < needed:
        raise RuntimeError(f'Setup needs {needed / 1e9:.1f} GB of free space on the drive containing {folder}.')
    count_files = sum(len(items) for _, items in pending)
    index = 0
    completed = 0
    expanded = 0
    for target, entries in pending:
        staging.mkdir()
        installed = []
        for entry in sorted(entries, key=lambda item: item['size'], reverse=True):
            name = unquote(urlsplit(entry['url']).path.split('/')[-1])
            wheel = cache / name
            index += 1
            label = name.split('-')[0].replace('_', ' ')
            details = dict(package=label, index=index, count=count_files, bytesTotal=total)
            last = 0

            def progress(count):
                nonlocal last
                now = time.monotonic()
                if now - last > 0.25 or count == entry['size']:
                    last = now
                    notify('Downloading audio engine', f'{(completed + count) / 1e6:.0f} of {total / 1e6:.0f} MB',
                           60 * (completed + count) / total + 30 * expanded / unpacked,
                           **details, bytesReady=completed + count, verified=index - 1)

            def extracting(count):
                nonlocal last
                now = time.monotonic()
                if now - last > 0.4:
                    last = now
                    notify('Installing audio engine', f'Unpacking {label}',
                           60 * completed / total + 30 * (expanded + count) / unpacked,
                           **details, bytesReady=completed, verified=index)

            fetch(entry['url'], wheel, entry['size'], entry['sha256'], progress)
            completed += entry['size']
            last = 0
            extract(wheel, staging, extracting)
            expanded += entry['unpacked']
            installed.append(wheel)
        # Windows antivirus can briefly hold a handle after a DLL is closed.
        for attempt in range(12):
            try:
                staging.rename(target)
                break
            except PermissionError:
                if attempt == 11:
                    raise
                time.sleep(0.5)
        for wheel in installed:
            wheel.unlink(missing_ok=True)
    notify('Checking audio engine', 'Testing ' + device.upper(), 90)


def launch(folder, device):
    os.environ['UNWEAVE_DEVICE'] = device
    if sys.platform == 'win32':
        shared = folder / 'common'
        sys.path[1:1] = [str(folder / device), str(shared)]
        os.environ['UNWEAVE_FFMPEG'] = str(shared / 'ffmpeg-9.1-essentials_build' / 'bin')
    elif sys.platform == 'darwin':
        from utils.mac_runtime import start_diagnostics
        os.environ['PATH'] += ':/opt/homebrew/bin:/usr/local/bin'
        start_diagnostics(folder.parent)
    if device == 'cpu':
        os.environ['CUDA_VISIBLE_DEVICES'] = '-1'
    runpy.run_path(str(BACKEND / 'api.py'), run_name='__main__')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=('install', 'serve'))
    parser.add_argument('directory', type=Path)
    parser.add_argument('device', choices=('cpu', 'cuda', 'rocm', 'mps'))
    args = parser.parse_args()
    folder = args.directory.resolve() / VERSION
    if args.action == 'install':
        try:
            install(folder, args.device)
        except Exception as exc:
            print(str(exc), file=sys.stderr)
            sys.exit(1)
    else:
        launch(folder, args.device)
