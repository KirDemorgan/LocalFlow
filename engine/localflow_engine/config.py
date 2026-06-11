from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel


def app_data_dir() -> Path:
    if os.name == "nt":
        base = Path(os.environ.get("APPDATA", Path.home() / "AppData/Roaming"))
    else:
        base = Path.home() / "Library/Application Support"
    d = base / "LocalFlow"
    d.mkdir(parents=True, exist_ok=True)
    return d


def models_dir() -> Path:
    d = app_data_dir() / "models"
    d.mkdir(parents=True, exist_ok=True)
    return d


class EngineConfig(BaseModel):
    asr_model: str = "whisper-large-v3-turbo"
    fmt_model: str | None = None
    remove_fillers: bool = True
    device: str = "auto"          # auto | cuda | cpu
    language: str = "auto"        # auto | ru | en
    input_device: int | None = None
    max_recording_sec: int = 300
    min_recording_sec: float = 0.5

    def resolve_device(self) -> str:
        if self.device in ("cuda", "cpu"):
            return self.device
        return "cuda" if _cuda_available() else "cpu"

    @classmethod
    def load(cls) -> "EngineConfig":
        path = _config_path()
        if path.exists():
            try:
                return cls.model_validate_json(path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return cls()

    def save(self) -> None:
        _config_path().write_text(self.model_dump_json(indent=2), encoding="utf-8")


def _config_path() -> Path:
    return app_data_dir() / "engine_config.json"


def _cuda_available() -> bool:
    try:
        import ctranslate2

        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        return False


def enable_cuda_dlls() -> None:
    """ctranslate2 on Windows needs cuBLAS/cuDNN DLLs shipped as pip packages
    (nvidia-cublas-cu12, nvidia-cudnn-cu12); their bin dirs are not on PATH."""
    import site

    for site_dir in site.getsitepackages():
        nvidia_dir = Path(site_dir) / "nvidia"
        if not nvidia_dir.is_dir():
            continue
        for bin_dir in nvidia_dir.glob("*/bin"):
            os.add_dll_directory(str(bin_dir))
            os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ["PATH"]
