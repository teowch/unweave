#!/usr/bin/env bash
# Native, offline-engine packages for hardware qualification only.
# Run on the target platform. Requires system FFmpeg and native build tools.
set -euo pipefail
cd "$(dirname "$0")/.."
case "$1-$(uname -sm)" in
    "mac-Darwin arm64")
        triplet=aarch64-apple-darwin
        checksum=608715a9847420a9928bdf8d2fb8138b85fdd688880a5f957c25513160597255
        provider=mps
        requirements=requirements-macos.txt
        target=--mac ;;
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
        target=--linux ;;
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
"$python" -c 'import torch, audio_separator.separator, onnxruntime, soundfile, flask'
printf '{"provider":"%s","version":1}\n' "$provider" > "$stage/native.json"
npm --prefix frontend run build
cd electron
./node_modules/.bin/electron-builder "$target" --publish never
