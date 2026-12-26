# Unweave Studio 0.2.0 beta 3

Download [beta 3 and SHA256SUMS.txt](https://github.com/teowch/unweave/releases/tag/v0.2.0-beta.3). Both packages are unsigned. Compare the digest of your download with the corresponding line in the checksum file before installing.

## What's new in beta 3

- Save songs to **Favorites**, make ordered collections and move several songs at once. [Learn how to organize songs](ui-redesign.md#favorites-and-collections).
- If a YouTube import needs verification, open **Processes → Stopped**. You can [sign in using a temporary browser window or use an audio file](ui-redesign.md#when-a-link-needs-verification) without losing the title and separation choices. For YouTube links, install Node.js 22+ or Deno 2.3+ on your system path. Browser protections or YouTube may still prevent an import.
- The experimental Apple Silicon package includes a native resampling library. It recommends CPU, caps PyTorch CPU threads and GPU allocations, and releases the model after each pass.

## Installing on Apple Silicon

1. Download `Unweave-0.2.0-beta.3-mac-arm64.dmg` for an Apple Silicon Mac. In the download directory, run `shasum -a 256 Unweave-0.2.0-beta.3-mac-arm64.dmg` to check the digest.
2. Install FFmpeg and ffprobe. With Homebrew, run `brew install ffmpeg`. The app also checks `/opt/homebrew/bin` and `/usr/local/bin` for these tools. Python, the engine and libsamplerate are included.
3. Open the DMG, drag **Unweave Studio** to **Applications** and launch it there. The app is not notarized and macOS may block it.
4. Choose **CPU → Start engine**. Try a short local recording with **Six parts** first. The model downloads on first use. Apple GPU acceleration shares memory with other applications and is experimental.

Back up `~/Library/Application Support/unweave-studio/` with the app closed before upgrading. For device settings and local logs see [Mac diagnostics](#apple-silicon).

## Installing on Windows x64

Download `Unweave-0.2.0-beta.3-windows-x64.exe`. In the download directory, run `Get-FileHash .\Unweave-0.2.0-beta.3-windows-x64.exe -Algorithm SHA256` in PowerShell to check the digest. The installer is per user. No system Python, pip, CUDA toolkit or administrator access is required for the app. Graphics drivers are a separate prerequisite.

The beta uses its own installation directory and library. Keep your alpha installation and back up its library before uninstalling it. This beta does not automatically import the alpha library. The app stores songs, models and engines under the Electron user data directory, normally `%APPDATA%\unweave-studio`. To back up your work, close the app and copy the profile, including the hidden `Library/.unweave/` database directory. The `Library` folder holds the recordings and project metadata. Saved mixes and preferences live elsewhere in the profile.

### Upgrading from an earlier Windows beta

Beta 3 uses the same profile as betas 1 and 2. If you are upgrading from beta 1, these changes from beta 2 also apply.

- The uninstaller keeps the current account’s profile by default. Confirming removal twice deletes the local song library, mixes, settings, engines and models. Original files outside the profile are unaffected. Upgrades and ordinary silent uninstalls preserve the profile.
- Setup marks a compatible GPU as **Recommended**. Expand **Details** to see which package is downloading or installing and how many packages passed verification.
- **Processes** shows the current separation, waiting requests and up to 25 recent results. **Add song** and **Separate more** use the same queue. Clearing the list keeps the songs. If a separation needs recovery, use the recovery dialog. Other retryable errors appear under **Stopped**.
- Closing the window during processing prompts you to **Keep open** or **Quit now**. Escape keeps processing. Quitting interrupts the current separation and removes waiting requests. You can review interrupted work on the next launch if Unweave saved a recovery record.
- **Mixer** returns to the last song you opened. Use **Add to mix** to bring back a part or the source selector beneath an instrument to switch versions while keeping its mix controls.
- When available, the mixer defaults to **Vocal isolation** for vocals and the six-part versions of drums and bass. On upgrade from beta 1, unlocked tracks with several versions may switch to these defaults. Review the sources before exporting a saved mix.
- Light mode now applies to the packaged app and its window controls.

### Download and disk budget

All sizes below use decimal units. The Windows beta 3 installer is about 133 MB. It contains Electron, the renderer, the backend and a standalone Python 3.12.16 interpreter. The unpacked application occupies about 414 MB.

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
- **Apple Silicon** qualification builds recommend CPU. The experimental Apple GPU option uses native arm64 PyTorch with [MPS](https://docs.pytorch.org/docs/2.10/notes/mps.html). CPU and GPU share memory. See [native build checks](#native-qualification-builds) for setup and diagnostics.
- **AMD on Linux** uses [ROCm 7.1](https://pytorch.org/get-started/previous-versions/) with a matching driver and GPU. This path is experimental and requires native validation. The Windows installer does not include ROCm. [Windows Radeon support](https://rocm.docs.amd.com/projects/radeon-ryzen/en/latest/docs/compatibility/compatibilityrad/windows/windows_compatibility.html) depends on a separate SDK, compatible driver, GPU and PyTorch build. An ONNX DirectML provider alone cannot run these PyTorch models.

### Setup and recovery

- The app shows the full engine download and checks disk space before unpacking. Cancel or close setup and retry with the same device. Range requests resume partial files when the server supports them. The displayed size is the full size of each pending group.
- Network access is needed for PyPI, PyTorch, GitHub release assets and the Demucs file host. If setup reports a blocked connection, check access and retry. If it reports a missing Microsoft runtime DLL, check the [Microsoft Visual C++ x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist).
- The Windows bootstrap verifies pinned file sizes and SHA-256 hashes. It extracts prebuilt libraries with the standard library, without invoking pip or compiling on user machines. It stages shared files separately from CPU and CUDA packages. A versioned marker is written only after the backend returns the expected process ID and device. A failed switch attempts to restart the previous working engine.
- The backend uses a fresh loopback port and a random session path. It watches a pipe to exit if the desktop host dies. It loads both model architectures before declaring readiness. System reports the separator's actual PyTorch device.
- If files were damaged after installation, close the app and rename the affected version folder inside `engines`. Setup will offer a fresh download. Keep `Library` and `models` in place. Model files are rechecked before use, and interrupted transfers stay in temporary files until verified.

## Building and testing

Follow the [Windows build steps](../README.md#production-builds). Use `npm --prefix electron run pack` for just the unpacked app, or `npm --prefix electron run dist:win` to include the installer. The build verifies an [Astral standalone Python](https://github.com/astral-sh/python-build-standalone) archive, stages it in a new directory, builds the renderer and packages only the designated resources. It never packs an existing developer environment, model cache or FFmpeg vendor directory. The shell and renderer use their npm lockfiles. Upstream [FFmpeg binaries](https://github.com/GyanD/codexffmpeg/releases/tag/9.1) download on demand.

The dependency manifest is [engine-win32-x64.json](../backend/engine-win32-x64.json). For intentional upgrades run `scripts/lock-engine.py` with the pinned Windows interpreter on a build machine. Review changed URLs, hashes, wheel layouts and sizes. Repeat clean CPU and NVIDIA acceptance tests. The build itself never refreshes the lock. The [model manifest](../backend/model-lock.json) covers every file in the active catalog.

Run these checks from the repository root with the [Python test environment](../README.md#development-setup) installed. Set `$fixture` to a short local non-musical WAV. Each Windows smoke run creates a separate profile under `test-results/` and downloads the engine and six-part model. Run the CUDA check on a compatible NVIDIA machine.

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

For release qualification also run against the payload extracted from the NSIS installer. Check cancellation, retry, preflight, device reporting, separation, six loaded mix tracks, WAV export and relaunch. The smoke test checks that the mix, theme, favorite and collection survive a restart.

Run the [catalog check](../tests/release-models.py) with the packaged interpreter. Set `$resources` to the extracted app’s `resources` directory and `$profile` to the test profile printed by the CPU or CUDA smoke test. Pass `--cache` with a model directory to reuse files that match the pinned sizes and digests. Otherwise expect about 2.75 GB of downloads.

```powershell
& "$resources/python/python.exe" -I -B -u tests/release-models.py $resources --profile $profile
```

The catalog check runs each model in one process using short synthetic noise. Each vocal split uses the previous vocal output. The check verifies the expected tracks, sample rate, finite audio samples and release of the model instance. Listening quality, long tracks, other GPU generations and low-memory systems need additional testing.

### Native qualification builds

The [native build script](../scripts/build-native.sh) runs on the target platform. These experimental packages include the Python libraries at build time and need system FFmpeg and ffprobe at runtime. The Windows size estimates apply only to the Windows installer. Beta 3 includes an Apple Silicon DMG. Linux builds are available from source.

Use Node.js 24, npm and native build tools. Install the [three npm dependency sets](../README.md#development-setup) first. Run the commands below from the repository root.

#### Apple Silicon

The [Apple Silicon workflow](../.github/workflows/apple-silicon.yml) runs on pushes to `ci/apple-silicon` and `release/v*`. It verifies the DMG, copies the app from it and tests the installed copy on CPU and on MPS when available. Release branches also run the catalog check on CPU. Download the DMG and checksum from the artifact named with the commit SHA.

Build in a native arm64 shell. Install FFmpeg, libsamplerate and Apple's command line tools, including `lipo`. With Homebrew, run the following commands.

```sh
brew install ffmpeg libsamplerate
npm --prefix electron run dist:mac
```

To use an existing installation, set `LIBSAMPLERATE_PREFIX` to a directory containing `lib/libsamplerate.dylib` and `COPYING`. The script checks for arm64 support, bundles the library and license, then tests resampling with system library discovery disabled.

At setup, choose the recommended **CPU** and click **Start engine**. A profile from the earlier Mac build may prompt for a device again. **Apple GPU (experimental)** uses shared memory and can affect responsiveness. If separation fails on MPS, switch to CPU under **Settings → System → GPU setup**.

Run the smoke test with the executable inside the built app bundle and a short local WAV. These commands generate 12 seconds of low-level noise at 48 kHz to exercise resampling. Adjust the executable path to match your build.

```sh
app="dist-electron/release/mac-arm64/Unweave Studio.app/Contents/MacOS/Unweave Studio"
fixture="$(mktemp -d)/noise.wav"
ffmpeg -v error -f lavfi -i 'anoisesrc=d=12:r=48000:a=0.03' -ac 2 "$fixture"
node tests/release-smoke.cjs "$app" "$fixture" cpu
```

The Mac check verifies the default selection, reported device, six-part separation, model release, export and relaunch. For a stalled or interrupted pass, inspect `engines/separation.log` in the test profile printed by the script. The [runtime diagnostics](../backend/utils/mac_runtime.py) log the architecture, device, model stages, thread count, peak process memory and available MPS counters. The desktop host also records unexpected engine exits. The diagnostic log omits media paths.

For the installed app, look under `~/Library/Application Support/unweave-studio/engines/`. Repeat a separation and test a two-stage vocal job while watching [Activity Monitor → Memory](https://support.apple.com/guide/activity-monitor/view-memory-usage-actmntr1004/mac). Stop if the Mac becomes sluggish or memory pressure goes red. Record the time, macOS version, chip, input duration, preset and whether audio dropped out, an app exited, the desktop froze or the Mac restarted. Match the log with any crash or panic report.

To qualify MPS separately on a test Mac, replace `cpu` with `mps` in the smoke command. Compare MPS tensor and driver allocations after each release. The process lifetime peak (`peak_rss_mib`) cannot fall after cleanup. PyTorch uses up to four intra-op CPU threads and at most half the logical cores on multicore Macs. The [MPS watermarks](https://docs.pytorch.org/docs/2.10/mps_environment_variables.html) are 0.60 for earlier cleanup and 0.80 for the allocation limit, relative to Metal’s recommended working set. Stricter positive settings are honored. These limits cover only the MPS allocator. Both model families also allocate full-length audio buffers in CPU memory, so long recordings can still put pressure on the system.

#### Linux x86-64

Run `npm --prefix electron run dist:linux` for CPU. To bundle a GPU runtime, set `UNWEAVE_ACCELERATOR` to `cuda` or `rocm` for the build, for example `UNWEAVE_ACCELERATOR=rocm npm --prefix electron run dist:linux`. The targets are AppImage and deb.

Before distributing a native build, verify every model, exported files, CPU fallback, package size and platform signing on target hardware.
