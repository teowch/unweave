"""
AudioProcessor: Stateless executor for audio separation modules.
Handles the actual audio processing using the audio-separator library.
"""
from services.log_interceptor import intercept
import gc
import os
import logging
import json
from pathlib import Path
import sys
import weakref
import numpy as np
import soundfile as sf
from typing import Dict, Optional, Callable

from utils.onnxruntime_compat import ensure_onnxruntime_compat
from utils import mac_runtime

if sys.platform == "darwin":
    mac_runtime.configure_environment(os.environ)
    import torch
    mac_runtime.configure_threads(torch)

ensure_onnxruntime_compat()

from audio_separator.separator import Separator
from modules import MODULE_REGISTRY, get_module, load_model_data
from utils.download import fetch
from utils.hardware import verify_device

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


class StudioSeparator(Separator):
    """Resolve only the models shipped in our catalog, including offline."""

    def setup_torch_device(self, system_info):
        if os.environ.get("UNWEAVE_DEVICE") == "cpu":
            import torch
            self.torch_device = self.torch_device_cpu = torch.device("cpu")
            self.onnx_execution_provider = ["CPUExecutionProvider"]
        else:
            super().setup_torch_device(system_info)

    def list_supported_model_files(self):
        catalog = load_model_data()
        supported = {"Demucs": {}, "MDXC": {}}
        for config in MODULE_REGISTRY.values():
            name = config["model"]
            entry = catalog[name]
            family = "Demucs" if name.endswith(".yaml") else "MDXC"
            supported[family][entry["display_name"]] = entry
        return supported

    def download_file_if_not_exists(self, url, output_path):
        # The separator supplies an unversioned URL. Always use the locked source.
        path = Path(output_path)
        manifest = json.loads(Path(__file__).with_name("model-lock.json").read_text(encoding="utf8"))
        spec = manifest[path.name]
        last = -1

        def report(n):
            nonlocal last
            percent = n * 100 // spec["size"]
            if percent != last:
                print(f"{percent}% downloading {path.name}", file=sys.stderr)
                last = percent

        fetch(path=path, progress=report, **spec)

    def load_model(self, model_filename):
        super().load_model(model_filename)
        # audio-separator 0.41.1 prepends the same Demucs import path on every load.
        # Keep the first copy available for deserialization.
        if (model_filename.endswith(".yaml") and Path(sys.path[0]).name == "uvr_lib_v5"
                and sys.path[0] in sys.path[1:]):
            sys.path.pop(0)

        # 0.41.1 drops quiet tracks below 1e-6. Preserve the actual samples
        # when a song lacks a part, keeping all tracks the same length.
        instance = self.model_instance
        # 0.41.1's write_audio wrapper calls librosa.get_duration(filename=...)
        # just for logging. Its deprecation handler inspects every stack frame,
        # loading the lazy samplerate dylib and retaining audio until cyclic GC.
        writer = instance.write_audio_soundfile if instance.use_soundfile else instance.write_audio_pydub
        original = weakref.WeakMethod(writer)
        output_dir, rate = instance.output_dir, instance.sample_rate

        def write_track(stem_path, stem_source):
            if not stem_source.size or not np.isfinite(stem_source).all():
                raise ValueError("The model returned invalid samples.")
            if np.max(np.abs(stem_source)) < 1e-6:
                frames = stem_source.T if stem_source.shape[0] in (1, 2) else stem_source
                sf.write(os.path.join(output_dir, stem_path), frames, rate)
            else:
                original()(stem_path, stem_source)

        instance.write_audio = write_track

    def release_model(self):
        # 0.41.1 clears the cache while the RoFormer weights are still live,
        # and skips that cleanup entirely if inference raises.
        self.model_instance = None
        if self.torch_device.type == "mps":
            import torch
            gc.collect()
            try:
                torch.mps.empty_cache()
            except RuntimeError:
                logger.warning("Failed to release the MPS cache", exc_info=True)


class SilentVocalTrack(ValueError):
    """The prerequisite vocal pass finished but produced digital silence."""


class AudioProcessor:
    """
    Stateless executor for audio separation modules.
    
    This class focuses solely on running audio separations.
    Project/session state management is handled by AudioProject.
    """
    
    def __init__(self, output_format: str = "flac"):
        """
        Initialize the processor.
        
        Args:
            output_format: Output format for separated audio (default: flac)
        """
        self.output_format = output_format
        self.separator = StudioSeparator(output_format=self.output_format)
        self.provider = verify_device(self.separator.torch_device, os.environ.get("UNWEAVE_DEVICE"))
        if os.environ.get("ELECTRON_MODE") == "1":
            # Fail setup early if an architecture's optional dependencies are missing.
            from audio_separator.separator.architectures import demucs_separator, mdxc_separator
    
    def execute_module(
        self, 
        module_name: str, 
        input_path: str, 
        output_dir: str,
        interceptor_callback: Optional[Callable[[str, str], None]] = None
    ) -> Dict[str, str]:
        """
        Executes a single module separation.
        
        Args:
            module_name: Name of the module to execute
            input_path: Path to the input audio file
            output_dir: Directory to write output files
            interceptor_callback: Callback function (message, event_type) for progress updates
            
        Returns:
            Mapping of stem_key -> output_filepath
            
        Raises:
            ValueError: If module is unknown
        """
        config = get_module(module_name)
        if not config:
            raise ValueError(f"Unknown module: {module_name}")
        
        # A vocal-only pass cannot produce usable tracks from digital silence.
        # Check the dependent stem before fetching another large model.
        if config.get("depends_on") == "vocal_instrumental":
            with sf.SoundFile(input_path) as vocals:
                if not any(np.any(block) for block in vocals.blocks(blocksize=65536, dtype="float32")):
                    raise SilentVocalTrack("The vocal track is silent. Completed parts are available in Songs.")

        # Set output directory
        self.separator.output_dir = output_dir
        
        hint = " Try CPU in Settings → System → GPU setup." if self.provider == "MPS" else ""
        written = None
        try:
            mac_runtime.record_stage(module_name, "loading", self.provider)
            logger.info(f"Loading model: {config['model']} for {module_name}")
            with intercept(interceptor_callback, event_type="model_download"):
                self.separator.load_model(model_filename=config["model"])

            mac_runtime.record_stage(module_name, "separating", self.provider)
            logger.info(f"Processing module: {module_name}...")
            with intercept(interceptor_callback, event_type="processing"):
                written = self.separator.separate(
                    input_path,
                    custom_output_names=config["custom_output_names"]
                )
            if not written:
                raise RuntimeError(f"{module_name} failed to separate the audio. Check the input and available memory.{hint}")
        except SystemExit as exc:
            # MDXCSeparator.load_model calls sys.exit on a torch RuntimeError.
            # Convert it to a normal job failure so recovery can finish the batch.
            raise RuntimeError(f"Could not load the {module_name} model on {self.provider}.{hint}") from exc
        finally:
            self.separator.release_model()
            mac_runtime.record_stage(module_name, "released" if written else "failed", self.provider)
        
        # Map and return output paths
        outputs = {}
        for stem_key, filename in config["custom_output_names"].items():
            full_path = os.path.join(output_dir, f"{filename}.{self.output_format}")
            if os.path.exists(full_path):
                outputs[stem_key] = full_path
            else:
                raise RuntimeError(f"Separation did not produce {stem_key}. Retry the separation.")
        
        logger.info(f"Module '{module_name}' completed. Outputs: {list(outputs.keys())}")
        return outputs
