"""Exercise Apple Silicon policy and model lifetime without requiring Metal."""
import logging
from pathlib import Path
import sys
from types import SimpleNamespace
from unittest.mock import Mock
import weakref

import numpy as np
import pytest
import torch

from AudioProcessor import AudioProcessor, Separator, StudioSeparator
from utils import mac_runtime


def test_mac_defaults_to_cpu():
    env = {}
    mac_runtime.configure_environment(env)
    assert env["UNWEAVE_DEVICE"] == "cpu"
    assert env["PYTORCH_ENABLE_MPS_FALLBACK"] == "1"
    assert env["PYTORCH_MPS_HIGH_WATERMARK_RATIO"] == "0.8"
    assert env["PYTORCH_MPS_LOW_WATERMARK_RATIO"] == "0.6"


@pytest.mark.parametrize("high,low,expected", [
    ("0", "0", (0.8, 0.6)), ("1.7", "1.4", (0.8, 0.6)),
    ("bad", "nan", (0.8, 0.6)), ("0.5", "1.4", (0.5, 0.5)),
    ("0.5", "0.35", (0.5, 0.35)),
])
def test_mps_limits_cannot_be_disabled_or_exceed_stricter_settings(high, low, expected):
    env = {"UNWEAVE_DEVICE": "mps", "PYTORCH_MPS_HIGH_WATERMARK_RATIO": high,
           "PYTORCH_MPS_LOW_WATERMARK_RATIO": low}
    mac_runtime.configure_environment(env)
    assert env["UNWEAVE_DEVICE"] == "mps"
    assert (float(env["PYTORCH_MPS_HIGH_WATERMARK_RATIO"]),
            float(env["PYTORCH_MPS_LOW_WATERMARK_RATIO"])) == expected


@pytest.mark.parametrize("cores,existing,expected", [(12, 12, 4), (6, 6, 3), (8, 2, 2), (None, 1, 1)])
def test_mac_thread_budget(monkeypatch, cores, existing, expected):
    monkeypatch.setattr(mac_runtime.os, "cpu_count", lambda: cores)
    runtime = Mock()
    runtime.get_num_threads.return_value = existing
    mac_runtime.configure_threads(runtime)
    runtime.set_num_threads.assert_called_once_with(expected)


@pytest.mark.parametrize("soundfile", [False, True])
def test_demucs_reuses_import_path_and_writes_without_duration_probe(monkeypatch, tmp_path, soundfile):
    path = str(tmp_path / "uvr_lib_v5")
    monkeypatch.setattr(sys, "path", list(sys.path))
    writes = []

    class Model:
        use_soundfile = soundfile
        output_dir = str(tmp_path)
        sample_rate = 44100

        def write_audio_pydub(self, name, data):
            writes.append(("pydub", name))

        def write_audio_soundfile(self, name, data):
            writes.append(("soundfile", name))

    def load_model(self, model_filename):
        sys.path.insert(0, path)
        self.model_instance = Model()

    monkeypatch.setattr(Separator, "load_model", load_model)
    separator = StudioSeparator.__new__(StudioSeparator)
    separator.torch_device = torch.device("cpu")
    for _ in range(2):
        separator.load_model("htdemucs_6s.yaml")
        model = weakref.ref(separator.model_instance)
        separator.model_instance.write_audio("test.flac", np.ones((128, 2)))
        separator.release_model()
        assert model() is None
        assert sys.path.count(path) == 1
    assert writes == [("soundfile" if soundfile else "pydub", "test.flac")] * 2


@pytest.mark.parametrize("device", ["cpu", "mps"])
@pytest.mark.parametrize("failure", [None, "load", "inference", "empty", "missing"])
def test_model_released_on_every_exit(tmp_path, monkeypatch, device, failure):
    processor = AudioProcessor.__new__(AudioProcessor)
    processor.provider = device.upper()
    processor.output_format = "flac"
    separator = processor.separator = StudioSeparator.__new__(StudioSeparator)
    separator.torch_device = torch.device(device)
    refs = []

    class Model:
        pass

    def load_model(model_filename):
        separator.model_instance = Model()
        refs.append(weakref.ref(separator.model_instance))
        if failure == "load":
            raise SystemExit(1)

    def separate(path, custom_output_names):
        if failure == "inference":
            raise RuntimeError("inference failed")
        if failure == "empty":
            return []
        if failure != "missing":
            for name in custom_output_names.values():
                (Path(separator.output_dir) / (name + ".flac")).touch()
        return list(custom_output_names)

    separator.load_model = load_model
    separator.separate = separate
    def check_cache_order():
        assert refs[-1]() is None

    cache = Mock(side_effect=check_cache_order)
    monkeypatch.setattr(torch.mps, "empty_cache", cache)
    args = ("vocal_instrumental", "input.wav", str(tmp_path))
    if failure:
        with pytest.raises(RuntimeError) as exc:
            processor.execute_module(*args)
        if failure == "load":
            assert "Could not load" in str(exc.value)
            assert ("Try CPU" in str(exc.value)) == (device == "mps")
    else:
        assert len(processor.execute_module(*args)) == 2
    assert separator.model_instance is None
    assert refs[0]() is None
    assert cache.call_count == (1 if device == "mps" else 0)


def test_packaged_diagnostics_include_memory_but_no_media_paths(tmp_path, monkeypatch):
    log = logging.Logger("test")
    monkeypatch.setattr(mac_runtime, "_log", log)
    monkeypatch.setenv("UNWEAVE_DEVICE", "mps")
    monkeypatch.setitem(sys.modules, "resource", SimpleNamespace(
        RUSAGE_SELF=0, getrusage=lambda _: SimpleNamespace(ru_maxrss=128 * 2**20)))
    monkeypatch.setattr(torch.mps, "current_allocated_memory", lambda: 0)
    monkeypatch.setattr(torch.mps, "driver_allocated_memory", lambda: 64 * 2**20)
    monkeypatch.setattr(torch.mps, "recommended_max_memory", lambda: 8192 * 2**20)
    mac_runtime.start_diagnostics(tmp_path)
    try:
        mac_runtime.record_stage("htdemucs_6s", "released", "MPS")
        text = (tmp_path / "separation.log").read_text(encoding="utf-8")
        assert "htdemucs_6s released device=MPS" in text
        assert "peak_rss_mib=128" in text
        assert "mps_tensor_mib=0 mps_driver_mib=64 recommended_mib=8192" in text
        assert str(tmp_path) not in text
    finally:
        for handler in log.handlers:
            handler.close()
