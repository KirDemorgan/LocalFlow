"""Microphone capture: 16 kHz mono float32, RMS level callbacks."""

from __future__ import annotations

import threading
from collections.abc import Callable

import numpy as np
import sounddevice as sd

SAMPLE_RATE = 16_000
BLOCK_SIZE = 533  # ~30 level updates per second


class Recorder:
    def __init__(self, device: int | None = None,
                 on_level: Callable[[float], None] | None = None) -> None:
        self._device = device
        self._on_level = on_level
        self._chunks: list[np.ndarray] = []
        self._stream: sd.InputStream | None = None
        self._lock = threading.Lock()

    @property
    def is_recording(self) -> bool:
        return self._stream is not None

    def start(self) -> None:
        if self._stream is not None:
            return
        self._chunks = []

        def callback(indata: np.ndarray, frames: int, time_info, status) -> None:
            mono = indata[:, 0].copy()
            with self._lock:
                self._chunks.append(mono)
            if self._on_level is not None:
                rms = float(np.sqrt(np.mean(np.square(mono))))
                self._on_level(rms)

        self._stream = sd.InputStream(
            samplerate=SAMPLE_RATE,
            channels=1,
            dtype="float32",
            blocksize=BLOCK_SIZE,
            device=self._device,
            callback=callback,
        )
        self._stream.start()

    def stop(self) -> np.ndarray:
        stream, self._stream = self._stream, None
        if stream is not None:
            stream.stop()
            stream.close()
        with self._lock:
            if not self._chunks:
                return np.zeros(0, dtype=np.float32)
            audio = np.concatenate(self._chunks)
            self._chunks = []
        return audio

    def cancel(self) -> None:
        self.stop()


def duration_sec(audio: np.ndarray) -> float:
    return len(audio) / SAMPLE_RATE
