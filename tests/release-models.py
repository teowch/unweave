"""Exercise the entire model catalog with a packaged interpreter and synthetic noise."""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resources", type=Path, help="Resources directory of the packaged app")
    parser.add_argument("--profile", type=Path, help="Windows test profile from release-smoke.cjs")
    parser.add_argument("--cache", type=Path, help="Optional directory of previously downloaded models")
    args = parser.parse_args()
    backend = args.resources.resolve() / "backend"
    sys.path.insert(0, str(backend))
    from engine import VERSION
    from utils.download import matches

    device = "cpu"
    if sys.platform == "win32":
        if not args.profile:
            parser.error("Supply the Windows smoke test profile with --profile")
        engine = args.profile.resolve() / "engines" / VERSION
        device = json.loads((engine / "active.json").read_bytes())["device"]
        assert device in ("cuda", "cpu")
        sys.path[1:1] = [str(engine / device), str(engine / "common")]
        ffmpeg = engine / "common" / "ffmpeg-9.1-essentials_build" / "bin"
        os.environ["PATH"] = str(ffmpeg) + os.pathsep + os.environ["PATH"]
        os.environ["UNWEAVE_FFMPEG"] = str(ffmpeg)

    with tempfile.TemporaryDirectory(prefix="unweave-models-") as folder:
        root = Path(folder)
        models = root / "models"
        models.mkdir()
        if args.cache:
            for name, spec in json.loads((backend / "model-lock.json").read_bytes()).items():
                source = args.cache / name
                if matches(source, spec["size"], spec["sha256"]):
                    shutil.copyfile(source, models / name)
        os.environ.update(UNWEAVE_DEVICE=device, ELECTRON_MODE="1",
                          AUDIO_SEPARATOR_MODEL_DIR=str(models), LIBRARY_PATH=str(root / "library"),
                          UPLOAD_PATH=str(root / "uploads"))
        from AudioProcessor import AudioProcessor
        from modules import MODULE_REGISTRY
        import numpy as np
        import soundfile as sf

        processor = AudioProcessor()
        assert processor.provider.lower() == device
        sample = root / "noise.wav"
        sf.write(sample, np.random.default_rng(0).normal(0, 0.02, (44100 * 3, 2)), 44100)
        results = {}
        for name, config in MODULE_REGISTRY.items():
            parent = config.get("depends_on")
            source = results[parent][config["input_stem"]] if parent else sample
            output = root / name
            output.mkdir()
            tracks = processor.execute_module(name, str(source), str(output))
            assert tracks.keys() == config["custom_output_names"].keys(), name
            assert processor.separator.model_instance is None, name
            for filename in tracks.values():
                data, rate = sf.read(filename)
                assert rate == 44100 and len(data) and np.isfinite(data).all(), filename
            results[name] = tracks
            print("PASS", device, name, len(tracks), "tracks", flush=True)


if __name__ == "__main__":
    main()
