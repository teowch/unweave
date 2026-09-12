"""
Compatibility helpers for partially broken ONNX Runtime installs.
"""
import importlib
import logging
from importlib import metadata

logger = logging.getLogger(__name__)

_VERSION_PACKAGES = (
    "onnxruntime-gpu",
    "onnxruntime-directml",
    "onnxruntime-silicon",
    "onnxruntime",
)

_REQUIRED_EXPORTS = (
    "get_available_providers",
    "InferenceSession",
    "SessionOptions",
)


def _resolve_onnxruntime_version():
    for package_name in _VERSION_PACKAGES:
        try:
            return metadata.version(package_name)
        except metadata.PackageNotFoundError:
            continue

    return None


def ensure_onnxruntime_compat():
    """
    Repairs incomplete onnxruntime namespace-package imports in-place.

    Some installs leave `onnxruntime` without its top-level `__init__.py`,
    which strips the public API that audio-separator imports from. The low-level
    bindings may still work. Restore exports only when the public Python session
    wrapper is also available; the native InferenceSession has a different API.
    """
    ort = importlib.import_module("onnxruntime")

    if all(hasattr(ort, name) for name in _REQUIRED_EXPORTS):
        if not getattr(ort, "__version__", None):
            version = _resolve_onnxruntime_version()
            if version:
                ort.__version__ = version
        return ort

    ort_bindings = importlib.import_module("onnxruntime.capi.onnxruntime_pybind11_state")
    try:
        session_api = importlib.import_module("onnxruntime.capi.onnxruntime_inference_collection")
    except ImportError as exc:
        raise ImportError(
            "ONNX Runtime installation is incomplete. Reinstall your selected "
            "onnxruntime runtime package; its Python session wrapper is missing."
        ) from exc
    patched_names = []

    for name in dir(ort_bindings):
        if name.startswith("_") or hasattr(ort, name):
            continue

        setattr(ort, name, getattr(ort_bindings, name))
        patched_names.append(name)

    # audio-separator uses the public Python constructor, not the native binding.
    ort.InferenceSession = session_api.InferenceSession

    if not getattr(ort, "__version__", None):
        version = _resolve_onnxruntime_version()
        if version:
            ort.__version__ = version

    if patched_names:
        logger.warning(
            "Patched incomplete onnxruntime import with %s public attributes from low-level bindings",
            len(patched_names),
        )

    return ort
