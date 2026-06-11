import asyncio
import json

import numpy as np
import pytest
import websockets

from localflow_engine.asr.base import AsrResult
from localflow_engine.config import EngineConfig
from localflow_engine.formatter.rules import apply_basic_rules
from localflow_engine.protocol import Message
from localflow_engine.server import EngineServer
from localflow_engine.storage import Storage


class FakeEngine:
    model_id = "fake"

    def transcribe(self, audio, *, language_hint=None, vocabulary=None):
        return AsrResult(text="привет мир", language="ru",
                         avg_confidence=0.9, duration_sec=len(audio) / 16_000)


@pytest.fixture
async def server_port(tmp_path, unused_tcp_port=None):
    server = EngineServer(EngineConfig(), token="test-token")
    server.storage = Storage(tmp_path / "test.db")
    server.engine = FakeEngine()
    server.state = "ready"
    async with websockets.serve(server.handle, "127.0.0.1", 0) as ws_server:
        port = ws_server.sockets[0].getsockname()[1]
        yield port, server


async def _connect(port, token="test-token"):
    ws = await websockets.connect(f"ws://127.0.0.1:{port}")
    await ws.send(json.dumps({"type": "auth", "payload": {"token": token}}))
    return ws


async def _recv_until(ws, type_, timeout=5):
    async with asyncio.timeout(timeout):
        while True:
            message = Message.model_validate_json(await ws.recv())
            if message.type == type_:
                return message


async def test_ping_pong(server_port):
    port, _ = server_port
    ws = await _connect(port)
    await ws.send(json.dumps({"type": "ping", "id": "1", "payload": {}}))
    pong = await _recv_until(ws, "pong")
    assert pong.id == "1"
    await ws.close()


async def test_rejects_bad_token(server_port):
    port, _ = server_port
    ws = await websockets.connect(f"ws://127.0.0.1:{port}")
    await ws.send(json.dumps({"type": "auth", "payload": {"token": "wrong"}}))
    with pytest.raises(websockets.ConnectionClosed):
        await asyncio.wait_for(ws.recv(), timeout=5)


async def test_dictation_pipeline_with_fake_engine(server_port, monkeypatch):
    port, server = server_port

    class FakeRecorder:
        def __init__(self, *args, **kwargs):
            pass

        def start(self):
            pass

        def stop(self):
            return np.zeros(16_000, dtype=np.float32)

        def cancel(self):
            pass

    monkeypatch.setattr("localflow_engine.server.Recorder", FakeRecorder)
    ws = await _connect(port)
    await ws.send(json.dumps({"type": "recording.start", "payload": {}}))
    await ws.send(json.dumps({"type": "recording.stop", "payload": {}}))
    result = await _recv_until(ws, "dictation.result")
    assert result.payload["formatted"] == "Привет мир."
    assert result.payload["language"] == "ru"
    assert result.payload["dictation_id"] >= 1
    await ws.close()


async def test_too_short_recording(server_port, monkeypatch):
    port, server = server_port

    class FakeRecorder:
        def __init__(self, *args, **kwargs):
            pass

        def start(self):
            pass

        def stop(self):
            return np.zeros(100, dtype=np.float32)

        def cancel(self):
            pass

    monkeypatch.setattr("localflow_engine.server.Recorder", FakeRecorder)
    ws = await _connect(port)
    await ws.send(json.dumps({"type": "recording.start", "payload": {}}))
    await ws.send(json.dumps({"type": "recording.stop", "payload": {}}))
    err = await _recv_until(ws, "dictation.error")
    assert err.payload["code"] == "too_short"
    await ws.close()


async def test_model_list(server_port):
    port, _ = server_port
    ws = await _connect(port)
    await ws.send(json.dumps({"type": "model.list", "id": "42", "payload": {}}))
    reply = await _recv_until(ws, "model.list")
    assert reply.id == "42"
    models = reply.payload["models"]
    assert len(models) >= 3
    assert {m["id"] for m in models} >= {"whisper-small", "whisper-large-v3-turbo"}
    for m in models:
        assert m["state"] in ("not_downloaded", "downloading", "downloaded", "active")
    await ws.close()


def test_basic_rules():
    assert apply_basic_rules("привет мир") == "Привет мир."
    assert apply_basic_rules("  hello   world  ") == "Hello world."
    assert apply_basic_rules("уже с точкой.") == "Уже с точкой."
    assert apply_basic_rules("") == ""
