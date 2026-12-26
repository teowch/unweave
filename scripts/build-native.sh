#!/usr/bin/env bash
# Native, offline-engine packages for hardware qualification only.
# Run on the target platform. Requires system FFmpeg and native build tools.
set -euo pipefail
cd "$(dirname "$0")/.."
version=1
case "$1-$(uname -sm)" in
    "mac-Darwin arm64")
        triplet=aarch64-apple-darwin
        checksum=608715a9847420a9928bdf8d2fb8138b85fdd688880a5f957c25513160597255
        provider=mps
        # Re-run setup once instead of auto-starting a previously recommended MPS engine.
        version=2
        requirements=requirements-macos.txt
        target=(--mac --arm64)
        samplerate_prefix=${LIBSAMPLERATE_PREFIX:-$(brew --prefix libsamplerate)}
        lipo "$samplerate_prefix/lib/libsamplerate.dylib" -verify_arch arm64 ;;
    "linux-Linux x86_64")
        triplet=x86_64-unknown-linux-gnu
        checksum=482ab7e324d42b0701f9ae88a8a86e9591b84a9a89d69e91d760796474609aad
        provider=${UNWEAVE_ACCELERATOR:-cpu}
        case "$provider" in
            cpu) requirements=requirements.txt ;;
            rocm) requirements=requirements-rocm.txt ;;
            cuda) requirements=requirements-win-linux.txt ;;
            *) echo "Expected cpu, rocm or cuda" >&2; exit 2 ;;
        esac
        target=(--linux) ;;
    *) echo "Use native Apple Silicon or Linux x86-64" >&2; exit 2 ;;
esac
command -v ffmpeg
command -v ffprobe
mkdir -p dist-electron
stage=$(mktemp -d "$PWD/dist-electron/stage-XXXXXXXX")
export UNWEAVE_STAGE="${stage##*/}"
curl -fsSL --retry 3 -o "$stage/python.tar.gz" "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-$triplet-install_only_stripped.tar.gz"
echo "$checksum  $stage/python.tar.gz" | shasum -a 256 -c -
tar -xf "$stage/python.tar.gz" -C "$stage"
python="$stage/python/bin/python3"
"$python" -m pip install --no-cache-dir -r "backend/$requirements"
"$python" -m pip check
if [[ "$1" == mac ]]; then
    # audio-separator 0.41.1 pins samplerate 0.1.0. Its platform-independent
    # wheel falls back to an Intel-only dylib on machines without libsamplerate.
    data=$("$python" -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')/samplerate/_samplerate_data
    cp -L "$samplerate_prefix/lib/libsamplerate.dylib" "$data/libsamplerate.dylib"
    cp "$samplerate_prefix/COPYING" "$data/libsamplerate-COPYING"
    # Exercise the bundled fallback even on a builder with a system installation.
    "$python" -I - <<'PY'
import platform
from unittest.mock import patch
import numpy as np

assert platform.machine() == "arm64"
with patch("ctypes.util.find_library", return_value=None):
    import samplerate
assert samplerate.resample(np.ones(1024, dtype=np.float32), 0.5, "sinc_fastest").size == 512
PY
fi
"$python" -I -c 'import torch, onnxruntime, soundfile, flask; from audio_separator.separator.architectures import demucs_separator, mdxc_separator'
printf '{"provider":"%s","version":%s}\n' "$provider" "$version" > "$stage/native.json"
npm --prefix frontend run build
cd electron
./node_modules/.bin/electron-builder "${target[@]}" --publish never
