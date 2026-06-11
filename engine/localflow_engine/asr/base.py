from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np


@dataclass
class AsrResult:
    text: str
    language: str
    avg_confidence: float | None
    duration_sec: float


class AsrEngine(Protocol):
    model_id: str

    def load(self, model_path: Path | str, device: str) -> None: ...

    def unload(self) -> None: ...

    def transcribe(self, audio: np.ndarray, *, language_hint: str | None = None,
                   vocabulary: list[str] | None = None) -> AsrResult: ...
