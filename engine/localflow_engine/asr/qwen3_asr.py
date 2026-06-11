"""Qwen3-ASR over a local llama-server (GGUF, ggml-org builds).

ADR — почему llama.cpp, а не официальный transformers-путь (пакет qwen-asr).
Замеры на RTX 4060 8GB / 12-поточном CPU, аудио 5.1 с, 2026-06-11:

    llama.cpp GGUF Q8_0, GPU   RTF 0.05   (~3 GB VRAM)
    qwen-asr transformers, GPU  RTF 0.24   (4.7 GB VRAM, bf16)
    llama.cpp GGUF Q8_0, CPU   RTF 0.23

Плюс к скорости: transformers-путь тянет torch (~3.5 GB) и зависимости
qwen-asr (gradio, flask, nagisa, soynlp) — неприёмлемо для упаковки.
Context biasing работает через system-сообщение; язык форсируется
префиллом ассистента "language X<asr_text>" — ровно так это делает
референсная реализация QwenLM/Qwen3-ASR. Длинное аудио mtmd режет на
30-секундные чанки сам: 62 с дали RTF 0.27 на GPU.
"""

from __future__ import annotations

import base64
import io
import json
import logging
import re
import secrets
import socket
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

import numpy as np

from ..config import app_data_dir
from . import llama_runtime
from .base import AsrResult

log = logging.getLogger("localflow.engine")

SAMPLE_RATE = 16_000
_CTX_SIZE = 10_240          # ~21 аудио-токен/с: 5 минут записи + глоссарий + вывод
_LOAD_TIMEOUT_SEC = 240

_OUTPUT_RE = re.compile(r"^\s*language\s+(\w+)\s*<asr_text>(.*)$", re.DOTALL)
_LANGUAGE_CODES = {
    "russian": "ru", "english": "en", "chinese": "zh", "german": "de",
    "french": "fr", "spanish": "es", "italian": "it", "portuguese": "pt",
    "japanese": "ja", "korean": "ko", "arabic": "ar", "ukrainian": "uk",
}
_LANGUAGE_NAMES = {code: name.capitalize() for name, code in _LANGUAGE_CODES.items()}


class Qwen3AsrEngine:
    def __init__(self, model_id: str) -> None:
        self.model_id = model_id
        self._proc = None
        self._base_url: str | None = None
        self._api_key: str | None = None

    def load(self, model_path: Path | str, device: str) -> None:
        snapshot = Path(model_path)
        ggufs = sorted(snapshot.rglob("*.gguf"))
        mmproj = next((g for g in ggufs if g.name.startswith("mmproj-")), None)
        model = next((g for g in ggufs if not g.name.startswith("mmproj-")), None)
        if model is None or mmproj is None:
            raise RuntimeError(f"model or mmproj gguf missing in {snapshot}")

        exe = llama_runtime.server_exe()
        if exe is None:
            exe = llama_runtime.ensure_server()

        port = _free_port()
        self._api_key = secrets.token_hex(16)
        args = [str(exe), "-m", str(model), "--mmproj", str(mmproj),
                "--host", "127.0.0.1", "--port", str(port),
                "-c", str(_CTX_SIZE), "-ngl", "99" if device == "cuda" else "0",
                "--no-webui", "--api-key", self._api_key]
        log_path = app_data_dir() / "llama-server.log"
        self._proc = llama_runtime.spawn_server(args, log_path)
        self._base_url = f"http://127.0.0.1:{port}"
        try:
            self._wait_ready()
        except Exception:
            self.unload()
            raise

    def unload(self) -> None:
        if self._proc is not None:
            llama_runtime._terminate(self._proc)
            self._proc = None
        self._base_url = None

    def transcribe(self, audio: np.ndarray, *, language_hint: str | None = None,
                   vocabulary: list[str] | None = None) -> AsrResult:
        if self._base_url is None:
            raise RuntimeError("model not loaded")
        duration = len(audio) / SAMPLE_RATE

        context = ""
        if vocabulary:
            context = "Глоссарий: " + ", ".join(vocabulary[:50]) + "."
        messages = [
            {"role": "system", "content": context},
            {"role": "user", "content": [{
                "type": "input_audio",
                "input_audio": {"data": _wav_b64(audio), "format": "wav"},
            }]},
        ]
        forced_name = _LANGUAGE_NAMES.get(language_hint or "")
        if forced_name:
            messages.append({"role": "assistant",
                             "content": f"language {forced_name}<asr_text>"})

        body = json.dumps({"messages": messages, "temperature": 0,
                           "max_tokens": 2048}).encode()
        request = urllib.request.Request(
            f"{self._base_url}/v1/chat/completions", data=body,
            headers={"Content-Type": "application/json",
                     "Authorization": f"Bearer {self._api_key}"})
        timeout = max(120.0, duration * 3)
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            data = json.loads(resp.read())
        raw = data["choices"][0]["message"]["content"]

        # llama-server returns the assistant prefill as part of the content,
        # so the forced-language reply still carries the "language X<asr_text>"
        # prefix and goes through the same parser.
        language, text = _parse_output(raw)
        if forced_name:
            language = language_hint or language
        return AsrResult(text=text, language=language,
                         avg_confidence=None, duration_sec=duration)

    def _wait_ready(self) -> None:
        assert self._proc is not None and self._base_url is not None
        deadline = time.monotonic() + _LOAD_TIMEOUT_SEC
        while time.monotonic() < deadline:
            if self._proc.poll() is not None:
                raise RuntimeError(
                    f"llama-server exited with code {self._proc.returncode} "
                    f"(see {app_data_dir() / 'llama-server.log'})")
            try:
                urllib.request.urlopen(f"{self._base_url}/health", timeout=2)
                return
            except (urllib.error.URLError, OSError):
                time.sleep(0.5)
        raise RuntimeError("llama-server did not become ready in time")


def _parse_output(raw: str) -> tuple[str, str]:
    match = _OUTPUT_RE.match(raw or "")
    if match is None:
        return "", (raw or "").strip()
    name, text = match.group(1), match.group(2).strip()
    if name == "None":
        return "", ""
    return _LANGUAGE_CODES.get(name.lower(), name.lower()), text


def _wav_b64(audio: np.ndarray) -> str:
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SAMPLE_RATE)
        out.writeframes(pcm.tobytes())
    return base64.b64encode(buf.getvalue()).decode()


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]
