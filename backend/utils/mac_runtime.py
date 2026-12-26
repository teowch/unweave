"""Apple Silicon separation settings and local, path-free diagnostics."""
import logging
from logging.handlers import RotatingFileHandler
import os
import platform


_log = logging.getLogger("unweave.mac")
_log.propagate = False


def configure_environment(env):
    # Run before importing torch. CPU and Metal compete for the same memory.
    env["UNWEAVE_DEVICE"] = env.get("UNWEAVE_DEVICE", "").strip().lower() or "cpu"
    env.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

    def limit(key, ceiling):
        try:
            value = float(env.get(key, ""))
        except ValueError:
            value = ceiling
        # Zero disables the limit. Keep stricter positive user settings.
        value = value if 0 < value <= ceiling else ceiling
        env[key] = str(value)
        return value

    high = limit("PYTORCH_MPS_HIGH_WATERMARK_RATIO", 0.8)
    limit("PYTORCH_MPS_LOW_WATERMARK_RATIO", min(0.6, high))


def configure_threads(torch):
    # Leave CPU capacity for interactive work, including when MPS falls back.
    threads = max(1, (os.cpu_count() or 2) // 2)
    torch.set_num_threads(min(4, threads, torch.get_num_threads()))


def start_diagnostics(directory):
    try:
        handler = RotatingFileHandler(directory / "separation.log", maxBytes=256 * 1024,
                                      backupCount=1, encoding="utf-8")
    except OSError:
        return
    handler.setFormatter(logging.Formatter("%(asctime)s pid=%(process)d %(message)s"))
    _log.addHandler(handler)
    _log.setLevel(logging.INFO)
    _log.info("starting macOS=%s arch=%s device=%s", platform.mac_ver()[0],
              platform.machine(), os.environ["UNWEAVE_DEVICE"])


def record_stage(module, stage, provider):
    if not _log.handlers:
        return
    import resource
    import torch

    # macOS reports ru_maxrss in bytes. It is a lifetime peak, not live memory.
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    _log.info("%s %s device=%s torch=%s threads=%d peak_rss_mib=%d",
              module, stage, provider, torch.__version__, torch.get_num_threads(), peak // 2**20)
    if provider == "MPS":
        try:
            _log.info("mps_tensor_mib=%d mps_driver_mib=%d recommended_mib=%d",
                      torch.mps.current_allocated_memory() // 2**20,
                      torch.mps.driver_allocated_memory() // 2**20,
                      torch.mps.recommended_max_memory() // 2**20)
        except RuntimeError:
            _log.info("MPS counters unavailable")
