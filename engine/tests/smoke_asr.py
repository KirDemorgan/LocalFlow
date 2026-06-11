"""Manual smoke test: downloads whisper-small (first run) and transcribes a wav.
Usage: python -m tests.smoke_asr path/to/file.wav
"""

import sys
import time
import wave

import numpy as np

from localflow_engine.config import EngineConfig
from localflow_engine.models.registry import create_engine


def load_wav(path: str) -> np.ndarray:
    with wave.open(path, "rb") as w:
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())
        audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if w.getnchannels() == 2:
            audio = audio.reshape(-1, 2).mean(axis=1)
    if rate != 16_000:
        idx = np.linspace(0, len(audio) - 1, int(len(audio) * 16_000 / rate))
        audio = np.interp(idx, np.arange(len(audio)), audio).astype(np.float32)
    return audio


def main() -> None:
    config = EngineConfig()
    device = config.resolve_device()
    print(f"device: {device}")

    t0 = time.perf_counter()
    engine = create_engine("whisper-small", device)
    print(f"model loaded in {time.perf_counter() - t0:.1f}s")

    audio = load_wav(sys.argv[1])
    print(f"audio: {len(audio) / 16_000:.1f}s")

    t0 = time.perf_counter()
    result = engine.transcribe(audio)
    print(f"transcribed in {time.perf_counter() - t0:.1f}s")
    print(f"language: {result.language}, confidence: {result.avg_confidence}")
    print(f"text: {result.text}")


if __name__ == "__main__":
    main()
