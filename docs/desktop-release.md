# Unweave Studio 0.2.0 beta 2

## Installing on Windows x64

Download the [Windows beta](https://github.com/teowch/unweave/releases/tag/v0.2.0-beta.2). The installer is unsigned. Compare its SHA-256 digest with the release checksum before running it. The installer is per user. No system Python, pip, CUDA toolkit or administrator access is required for the app. Graphics drivers are a separate prerequisite.

The beta uses its own installation directory and library. Keep your alpha installation and back up its library before uninstalling it. This beta does not automatically import the alpha library. The app stores songs, models and engines under the Electron user data directory, normally `%APPDATA%\unweave-studio`. Back up the library before removing the profile.

### What's new in beta 2

- The uninstaller keeps the current account’s profile by default. Confirming removal twice deletes the local song library, mixes, settings, engines and models. Original files outside the profile are unaffected. Upgrades and ordinary silent uninstalls preserve the profile.
- Setup marks a compatible GPU as **Recommended**. Expand **Details** to see which package is downloading or installing and how many packages passed verification.
- **Processes** shows the current separation, waiting requests and up to 25 recent results. **Add song** and **Separate more** use the same queue. Clearing the list keeps the songs. If a separation needs recovery, use the recovery dialog. Other retryable errors appear under **Stopped**.
- Closing the window during processing prompts you to **Keep open** or **Quit now**. Escape keeps processing. Quitting interrupts the current separation and removes waiting requests. You can review interrupted work on the next launch if Unweave saved a recovery record.
- **Mixer** returns to the last song you opened. Use **Add to mix** to bring back a part or the source selector beneath an instrument to switch versions while keeping its mix controls.
- When available, the mixer defaults to **Vocal isolation** for vocals and the six-part versions of drums and bass. On upgrade from beta 1, unlocked tracks with several versions may switch to these defaults. Review the sources before exporting a saved mix.
- Light mode now applies to the packaged app and its window controls.

### Download and disk budget

All sizes below use decimal units. The Windows beta 2 installer is about 133 MB. It contains Electron, the renderer, the backend and a standalone Python 3.12.16 interpreter. The unpacked application occupies about 414 MB.

| Choice | Engine download | Allow during setup | Total download through first six-part separation |
| --- | ---: | ---: | ---: |
| CPU | 399 MB | 2.05 GB | 587 MB |
| NVIDIA CUDA | 3.16 GB | 8.94 GB | 3.35 GB |

The last column includes the installer and the six-part model. Set aside extra space for audio files, exports and other models. Both engines share 280 MB of downloads including FFmpeg. Switching from CPU to CUDA downloads another 2.88 GB. Switching back reuses the installed CPU files. Setup uses temporary space for verified archives and deletes them after each group installs.

The GPU path still requires a large transfer. Most of it is the CUDA build of PyTorch itself. Bundling CPU and replacing it at launch would require both downloads. Separating the two also lets the CPU version work on Windows PCs without NVIDIA drivers. Shipping ONNX Runtime GPU would add another set of GPU libraries without accelerating any preset in this catalog.

| Model | First use | What gets downloaded |
| --- | ---: | --- |
| Six parts | 55 MB | Demucs six-part weights and configuration |
| Four parts | 84 MB | Demucs four-part weights and configuration |
| Vocals and instrumental | 639 MB | Dedicated vocal model |
| Lead and backing vocals | 913 MB extra | Runs on the dedicated vocal output |
| Male and female vocals | 527 MB extra per version | Runs on the same vocal output |

A first lead and backing request needs about 1.55 GB of models if neither stage is cached. All six models together use 2.75 GB. Local separation can run offline once the selected engine and models are installed. Importing a link still needs a network connection, and availability depends on the source website.

### Hardware

- **Windows NVIDIA** uses the [PyTorch 2.10.0 CUDA 12.8 distribution](https://pytorch.org/get-started/previous-versions/). This build offers CUDA for compute capabilities 7.5 through 12.0 and drivers at least 570.65, a conservative gate based on the [CUDA release notes](https://docs.nvidia.com/cuda/cuda-toolkit-release-notes/index.html). Setup chooses the matching card with the most VRAM and tests a real tensor calculation on that device. A failed check never reports CUDA as active. A successful test cannot guarantee every song will fit in GPU memory.
- **Windows CPU** is available independently, including on AMD and Intel machines. If CUDA fails, choose CPU, or update the NVIDIA driver and reopen the app. To switch later, open **Settings → System → GPU setup → Re-detect GPU**.
- **Apple Silicon** uses native arm64 PyTorch with [MPS](https://docs.pytorch.org/docs/2.10/notes/mps.html). Unsupported operations can fall back to CPU. **AMD on Linux** uses [ROCm 7.1](https://pytorch.org/get-started/previous-versions/) with a matching driver and GPU. Both paths are experimental and require native validation. The Windows installer does not include ROCm. [Windows Radeon support](https://rocm.docs.amd.com/projects/radeon-ryzen/en/latest/docs/compatibility/compatibilityrad/windows/windows_compatibility.html) depends on a separate SDK, compatible driver, GPU and PyTorch build. An ONNX DirectML provider alone cannot run these PyTorch models.

### Setup and recovery

- The app shows the full engine download and checks disk space before unpacking. Cancel or close setup and retry with the same device. Range requests resume partial files when the server supports them. The displayed size is the full size of each pending group.
- Network access is needed for PyPI, PyTorch, GitHub release assets and the Demucs file host. If setup reports a blocked connection, check access and retry. If it reports a missing Microsoft runtime DLL, check the [Microsoft Visual C++ x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist).
- The Windows bootstrap verifies pinned file sizes and SHA-256 hashes. It extracts prebuilt libraries with the standard library, without invoking pip or compiling on user machines. It stages shared files separately from CPU and CUDA packages. A versioned marker is written only after the backend returns the expected process ID and device. A failed switch attempts to restart the previous working engine.
- The backend uses a fresh loopback port and a random session path. It watches a pipe to exit if the desktop host dies. It loads both model architectures before declaring readiness. System reports the separator's actual PyTorch device.
- If files were damaged after installation, close the app and rename the affected version folder inside `engines`. Setup will offer a fresh download. Keep `Library` and `models` in place. Model files are rechecked before use, and interrupted transfers stay in temporary files until verified.

## Building and testing

Follow the [Windows build steps](../README.md#production-builds). The build verifies an [Astral standalone Python](https://github.com/astral-sh/python-build-standalone) archive, stages it in a new directory, builds the renderer and packages only the designated resources. It never packs an existing developer environment, model cache or FFmpeg vendor directory. The shell and renderer use their npm lockfiles. Upstream [FFmpeg binaries](https://github.com/GyanD/codexffmpeg/releases/tag/9.1) download on demand.

The dependency manifest is [engine-win32-x64.json](../backend/engine-win32-x64.json). For intentional upgrades run `scripts/lock-engine.py` with the pinned Windows interpreter on a build machine. Review changed URLs, hashes, wheel layouts and sizes. Repeat clean CPU and NVIDIA acceptance tests. The build itself never refreshes the lock. The [model manifest](../backend/model-lock.json) covers every file in the active catalog.

Run these checks with a short, local non-musical WAV fixture from the repository root. Each smoke run creates a separate test profile and downloads the engine and six-part model.

```powershell
node --test tests/engine.test.cjs tests/queue-close.test.cjs
npm --prefix frontend run lint -- --max-warnings=0
npm --prefix frontend test
backend/.venv/Scripts/python.exe -m pytest backend/tests -q
$exe = 'dist-electron/release/win-unpacked/Unweave Studio.exe'
$fixture = 'path/to/local-test-input.wav'
node tests/release-smoke.cjs $exe $fixture cpu
node tests/release-smoke.cjs $exe $fixture cuda
```

Two Windows checks exercise NSIS in disposable folders under `test-results`. Pass the installed electron-builder tools from the local cache. The first stops the real payload copy and verifies every file on retry. The second scripts the uninstall prompts against a temporary profile. Neither check registers or removes a Windows installation.

```powershell
$cache = Join-Path $env:LOCALAPPDATA 'electron-builder/Cache/nsis'
$nsis = Join-Path $cache 'nsis-3.0.4.1/makensis.exe'
$plugins = Join-Path $cache 'nsis-resources-3.4.1/plugins/x86-unicode'
$installer = Get-ChildItem dist-electron/release -Filter '*-windows-x64.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
node tests/install-interruption.cjs $installer.FullName $nsis $plugins
node tests/uninstall-smoke.cjs (Split-Path $exe) $nsis
```

For release qualification also run against the payload extracted from the NSIS installer. Check cancellation, retry, preflight, device reporting, separation, six loaded mix tracks, WAV export and relaunch. The CUDA qualification machine used an NVIDIA GeForce RTX 5070 with driver 617.42. All six model paths were exercised using short non-musical input. These are functional checks. Listening quality, long tracks, other GPU generations and low-memory systems need additional testing.

### Native qualification builds

Use Node 24, npm, system FFmpeg and ffprobe, and native Python build tools. Install npm dependencies first. Run `npm --prefix electron run dist:mac` on an Apple Silicon Mac or `UNWEAVE_ACCELERATOR=rocm npm --prefix electron run dist:linux` on Linux x86-64. The Linux script also accepts `cpu` and `cuda`. These qualification packages include the selected Python libraries at build time, so the Windows size figures do not apply. No Mac or Linux binaries are published in this beta. Before distributing either, verify all model paths, output files, device fallback, installer size and platform signing on target hardware.
