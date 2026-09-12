import types
import pytest

from utils import onnxruntime_compat


def test_ensure_onnxruntime_compat_patches_namespace_package(monkeypatch):
    ort_module = types.ModuleType("onnxruntime")
    ort_bindings = types.ModuleType("onnxruntime.capi.onnxruntime_pybind11_state")
    session_api = types.ModuleType("onnxruntime.capi.onnxruntime_inference_collection")

    class FakeInferenceSession:
        pass

    class FakeSessionOptions:
        pass

    ort_bindings.InferenceSession = object
    session_api.InferenceSession = FakeInferenceSession
    ort_bindings.SessionOptions = FakeSessionOptions
    ort_bindings.get_available_providers = lambda: ["CPUExecutionProvider"]
    ort_bindings.get_device = lambda: "CPU"

    def fake_import_module(name):
        if name == "onnxruntime":
            return ort_module
        if name == "onnxruntime.capi.onnxruntime_pybind11_state":
            return ort_bindings
        if name == "onnxruntime.capi.onnxruntime_inference_collection":
            return session_api
        raise ModuleNotFoundError(name)

    monkeypatch.setattr(onnxruntime_compat.importlib, "import_module", fake_import_module)
    monkeypatch.setattr(onnxruntime_compat.metadata, "version", lambda package_name: "1.23.2")

    repaired_module = onnxruntime_compat.ensure_onnxruntime_compat()

    assert repaired_module is ort_module
    assert repaired_module.InferenceSession is FakeInferenceSession
    assert repaired_module.SessionOptions is FakeSessionOptions
    assert repaired_module.get_available_providers() == ["CPUExecutionProvider"]
    assert repaired_module.__version__ == "1.23.2"


def test_missing_python_wrapper_does_not_expose_native_session(monkeypatch):
    ort = types.ModuleType("onnxruntime")
    bindings = types.SimpleNamespace(InferenceSession=object)

    def import_module(name):
        if name == "onnxruntime":
            return ort
        if name == "onnxruntime.capi.onnxruntime_pybind11_state":
            return bindings
        raise ModuleNotFoundError(name)

    monkeypatch.setattr(onnxruntime_compat.importlib, "import_module", import_module)
    with pytest.raises(ImportError, match="session wrapper is missing"):
        onnxruntime_compat.ensure_onnxruntime_compat()
    assert not hasattr(ort, "InferenceSession")
