import base64
import io
import wave

import numpy as np

from localflow_engine.asr.qwen3_asr import _parse_output, _wav_b64
from localflow_engine.models.registry import load_specs


def test_parse_output_with_language_tag():
    language, text = _parse_output(
        "language English<asr_text>Hello world. This is a test.")
    assert language == "en"
    assert text == "Hello world. This is a test."


def test_parse_output_russian():
    language, text = _parse_output("language Russian<asr_text>Привет, мир.")
    assert language == "ru"
    assert text == "Привет, мир."


def test_parse_output_empty_audio():
    assert _parse_output("language None<asr_text>") == ("", "")


def test_parse_output_unknown_language_passes_through():
    language, text = _parse_output("language Cantonese<asr_text>text")
    assert language == "cantonese"
    assert text == "text"


def test_parse_output_without_tag_returns_text_as_is():
    language, text = _parse_output("plain transcription")
    assert language == ""
    assert text == "plain transcription"


def test_parse_output_none_and_empty():
    assert _parse_output("") == ("", "")
    assert _parse_output(None) == ("", "")


def test_wav_b64_roundtrip():
    audio = np.sin(np.linspace(0, 100, 16_000)).astype(np.float32) * 0.5
    decoded = base64.b64decode(_wav_b64(audio))
    with wave.open(io.BytesIO(decoded), "rb") as w:
        assert w.getframerate() == 16_000
        assert w.getnchannels() == 1
        assert w.getsampwidth() == 2
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    restored = pcm.astype(np.float32) / 32767
    assert len(restored) == len(audio)
    assert np.abs(restored - audio).max() < 1e-3


def test_registry_has_qwen3_asr_models():
    specs = load_specs()
    for model_id in ("qwen3-asr-1.7b", "qwen3-asr-0.6b"):
        spec = specs[model_id]
        assert spec.engine == "qwen3_asr"
        assert spec.category == "asr"
        assert spec.file_pattern == "*Q8_0.gguf"
        assert spec.repo_id.startswith("ggml-org/")
