"""Model registry. M1: only whisper-small, auto-downloaded by faster-whisper
into the LocalFlow models dir. M2 will replace this with registry.json,
explicit downloads, SHA256 checks and the full catalog from docs/TZ.md §4.2."""

from __future__ import annotations

from dataclasses import dataclass

from ..config import models_dir


@dataclass(frozen=True)
class AsrModelSpec:
    model_id: str
    engine: str
    source: str  # faster-whisper model name or HF repo id


ASR_MODELS: dict[str, AsrModelSpec] = {
    "whisper-small": AsrModelSpec("whisper-small", "faster_whisper", "small"),
    "whisper-large-v3-turbo": AsrModelSpec(
        "whisper-large-v3-turbo", "faster_whisper", "deepdml/faster-whisper-large-v3-turbo-ct2"
    ),
}


def create_engine(model_id: str, device: str):
    spec = ASR_MODELS.get(model_id)
    if spec is None:
        raise ValueError(f"unknown model: {model_id}")
    if spec.engine == "faster_whisper":
        if device == "cuda":
            from ..config import enable_cuda_dlls

            enable_cuda_dlls()
        from faster_whisper import WhisperModel

        from ..asr.faster_whisper_engine import FasterWhisperEngine

        engine = FasterWhisperEngine(model_id)
        compute_type = "float16" if device == "cuda" else "int8"
        engine._model = WhisperModel(
            spec.source,
            device=device,
            compute_type=compute_type,
            download_root=str(models_dir()),
        )
        return engine
    raise ValueError(f"unknown engine: {spec.engine}")
