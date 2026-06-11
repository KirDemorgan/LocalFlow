from __future__ import annotations

import math
from pathlib import Path

import numpy as np

from .base import AsrResult


class FasterWhisperEngine:
    """faster-whisper (CTranslate2). vad_filter uses the bundled Silero VAD."""

    def __init__(self, model_id: str = "whisper-small") -> None:
        self.model_id = model_id
        self._model = None

    def load(self, model_path: Path | str, device: str) -> None:
        from faster_whisper import WhisperModel

        compute_type = "float16" if device == "cuda" else "int8"
        self._model = WhisperModel(str(model_path), device=device,
                                   compute_type=compute_type)

    def unload(self) -> None:
        self._model = None

    def transcribe(self, audio: np.ndarray, *, language_hint: str | None = None,
                   vocabulary: list[str] | None = None) -> AsrResult:
        if self._model is None:
            raise RuntimeError("model not loaded")

        initial_prompt = None
        if vocabulary:
            initial_prompt = "Глоссарий: " + ", ".join(vocabulary[:50]) + "."

        segments, info = self._model.transcribe(
            audio,
            language=language_hint,
            initial_prompt=initial_prompt,
            vad_filter=True,
            beam_size=5,
        )
        parts: list[str] = []
        logprobs: list[float] = []
        for seg in segments:
            parts.append(seg.text)
            if seg.avg_logprob is not None:
                logprobs.append(seg.avg_logprob)

        text = " ".join(p.strip() for p in parts).strip()
        confidence = math.exp(sum(logprobs) / len(logprobs)) if logprobs else None
        return AsrResult(text=text, language=info.language,
                         avg_confidence=confidence,
                         duration_sec=len(audio) / 16_000)
