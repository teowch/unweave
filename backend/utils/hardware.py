"""
Hardware detection utilities for audio processing.
"""
import logging
import platform
import sys
import shutil
import os
import subprocess
from typing import Dict, Any

from utils.onnxruntime_compat import ensure_onnxruntime_compat

logger = logging.getLogger(__name__)


def get_cpu_name() -> str:
    """
    Returns the friendly CPU name using standard libraries across platforms.
    """
    try:
        if platform.system() == "Windows":
            import winreg
            key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            cpu_name = winreg.QueryValueEx(key, "ProcessorNameString")[0]
            winreg.CloseKey(key)
            return cpu_name.strip()
        
        elif platform.system() == "Darwin":
            command = ["/usr/sbin/sysctl", "-n", "machdep.cpu.brand_string"]
            return subprocess.check_output(command).strip().decode()
            
        elif platform.system() == "Linux":
            with open("/proc/cpuinfo", "r") as f:
                for line in f:
                    if "model name" in line:
                        return line.split(":")[1].strip()
                        
    except Exception as e:
        logger.warning(f"Failed to get friendly CPU name: {e}")
        
    # Fallback
    return platform.processor() or platform.machine()


def verify_device(device, requested=None):
    """Exercise the device chosen by the PyTorch separator, including a host readback."""
    import torch
    provider = {"cpu": "CPU", "mps": "MPS", "cuda": "ROCm" if torch.version.hip else "CUDA"}[device.type]
    if requested and requested.lower() != provider.lower():
        raise RuntimeError(f"{requested.upper()} is unavailable. Check your graphics driver or choose CPU.")
    with torch.inference_mode():
        sample = torch.ones((8, 8), device=device)
        if (sample @ sample)[0, 0].item() != 8:
            raise RuntimeError(f"{provider} failed the calculation check.")
    return provider


def get_system_info(provider=None) -> Dict[str, Any]:
    if provider is None:
        from services.container import audio_service
        provider = audio_service.processor.provider
    is_accelerated = provider != "CPU"

    info = {
        'execution_provider': provider,
        'gpu_accelerated': is_accelerated,
        'python_version': f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        'os_info': f"{platform.system()} {platform.release()}",
        'onnxruntime_version': None,
        'pytorch_version': None,
        'audio_separator_version': None,
        'ffmpeg_available': False,
        'gpu_name': None,
        'gpu_memory_gb': None,
        'cpu_count': os.cpu_count(),
        'processor': get_cpu_name(),
        'disk_total_gb': None,
        'disk_free_gb': None,
        'disk_used_percent': None,
    }

    # Get Disk Usage
    try:
        total, used, free = shutil.disk_usage(os.environ.get("LIBRARY_PATH", "."))
        info['disk_total_gb'] = round(total / (1024 ** 3), 1)
        info['disk_free_gb'] = round(free / (1024 ** 3), 1)
        info['disk_used_percent'] = round((used / total) * 100, 1)
    except Exception as e:
        logger.warning(f"Error getting disk info: {e}")
    
    # Get ONNX Runtime version
    try:
        onnxruntime = ensure_onnxruntime_compat()
        info['onnxruntime_version'] = onnxruntime.__version__
    except ImportError:
        pass
    
    # Get PyTorch version and GPU info
    try:
        import torch
        info['pytorch_version'] = torch.__version__
        
        if provider == 'MPS':
            info['gpu_name'] = info['processor']
        elif provider in ('CUDA', 'ROCm') and torch.cuda.is_available():
            info['gpu_name'] = torch.cuda.get_device_name(0)
            # Get GPU memory in GB
            total_memory = torch.cuda.get_device_properties(0).total_memory
            info['gpu_memory_gb'] = round(total_memory / (1024 ** 3), 1)
    except ImportError:
        pass
    except Exception as e:
        logger.warning(f"Error getting GPU info: {e}")
    
    # Get audio-separator version
    try:
        import audio_separator
        info['audio_separator_version'] = audio_separator.__version__
    except (ImportError, AttributeError):
        # Try alternative method
        try:
            from importlib.metadata import version
            info['audio_separator_version'] = version('audio-separator')
        except Exception:
            pass
    
    # Check FFmpeg availability
    try:
        result = subprocess.run(['ffmpeg', '-version'], capture_output=True, timeout=5)
        info['ffmpeg_available'] = result.returncode == 0
    except Exception:
        info['ffmpeg_available'] = False
    
    return info



def detect_gpu_hardware() -> Dict[str, Any]:
    """Report the running engine. New installs are planned by the desktop host."""
    info = get_system_info()
    runtime = info['execution_provider'].lower()
    return {
        'vendor': {'cuda': 'nvidia', 'rocm': 'amd', 'mps': 'apple'}.get(runtime, 'none'),
        'runtime': runtime, 'gpu_name': info['gpu_name'],
    }
