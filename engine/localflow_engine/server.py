"""WebSocket sidecar server. Listens on 127.0.0.1 only; the first message must
be {"type": "auth", "payload": {"token": ...}} matching --token."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import time

from .asr.base import AsrEngine
from .audio import Recorder, duration_sec
from .config import EngineConfig
from .formatter.rules import apply_basic_rules
from .models import registry
from .protocol import (
    DictationErrorPayload,
    DictationResultPayload,
    DownloadProgressPayload,
    EngineStatusPayload,
    Message,
    msg,
)
from .storage import Storage

log = logging.getLogger("localflow.engine")

LEVEL_SEND_INTERVAL = 1 / 30


class EngineServer:
    def __init__(self, config: EngineConfig, token: str) -> None:
        self.config = config
        self.token = token
        self.device = config.resolve_device()
        self.state = "loading"
        self.engine: AsrEngine | None = None
        self.storage = Storage()
        self.recorder: Recorder | None = None
        self._ws = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._last_level_sent = 0.0
        self._downloads: dict[str, object] = {}

    async def load_model(self) -> None:
        self.state = "loading"
        await self._send_status()
        try:
            self.engine = await asyncio.to_thread(
                self._create_engine_with_fallback)
            self.state = "ready"
        except Exception:
            log.exception("model load failed")
            self.state = "error"
        await self._send_status()

    def _create_engine_with_fallback(self) -> AsrEngine:
        if self.device == "cuda":
            try:
                engine = registry.create_engine(self.config.asr_model, "cuda")
                engine.transcribe(_warmup_audio())
                return engine
            except Exception:
                log.exception("CUDA init failed, falling back to CPU")
                self.device = "cpu"
        return registry.create_engine(self.config.asr_model, "cpu")

    async def handle(self, ws) -> None:
        first = json.loads(await ws.recv())
        if first.get("type") != "auth" or first.get("payload", {}).get("token") != self.token:
            await ws.close(4401, "unauthorized")
            return
        self._ws = ws
        self._loop = asyncio.get_running_loop()
        await self._send_status()
        try:
            async for raw in ws:
                try:
                    message = Message.model_validate_json(raw)
                    await self._dispatch(message)
                except Exception:
                    log.exception("failed to handle message: %.200s", raw)
                    await self._send("dictation.error", DictationErrorPayload(
                        code="internal", message="engine internal error"))
        finally:
            if self._ws is ws:
                self._ws = None
                self._cancel_recording()

    async def _dispatch(self, message: Message) -> None:
        if message.type == "ping":
            await self._send("pong", {}, id_=message.id)
        elif message.type == "engine.status":
            await self._send_status()
        elif message.type == "recording.start":
            await self._start_recording()
        elif message.type == "recording.stop":
            await self._stop_recording()
        elif message.type == "recording.cancel":
            self._cancel_recording()
            self.state = "ready"
            await self._send_status()
        elif message.type == "config.update":
            self.config = self.config.model_copy(update=message.payload)
        elif message.type == "dictation.annotate":
            self.storage.annotate_app(message.payload["dictation_id"],
                                      message.payload["app_name"])
        elif message.type == "model.list":
            await self._send("model.list", {"models": self._model_list()},
                             id_=message.id)
        elif message.type == "model.download":
            asyncio.ensure_future(self._download_model(message.payload["model_id"]))
        elif message.type == "model.download.cancel":
            self._cancel_download(message.payload["model_id"])
        elif message.type == "model.activate":
            asyncio.ensure_future(self._activate_model(message.payload["model_id"]))
        elif message.type == "model.delete":
            await self._delete_model(message.payload["model_id"])
        else:
            log.warning("unknown message type: %s", message.type)

    def _model_list(self) -> list[dict]:
        models = []
        for spec in registry.load_specs().values():
            if spec.id in self._downloads:
                state = "downloading"
            elif spec.id == self.config.asr_model and self.state == "ready":
                state = "active"
            elif registry.is_downloaded(spec):
                state = "downloaded"
            else:
                state = "not_downloaded"
            models.append({
                "id": spec.id, "name": spec.name,
                "description": spec.description, "languages": spec.languages,
                "size_bytes": spec.size_bytes, "state": state,
            })
        return models

    async def _broadcast_models(self) -> None:
        await self._send("model.list", {"models": self._model_list()})

    async def _download_model(self, model_id: str) -> None:
        import multiprocessing as mp

        spec = registry.load_specs().get(model_id)
        if spec is None or model_id in self._downloads:
            return
        proc = mp.Process(target=registry.download_blocking, args=(model_id,),
                          daemon=True)
        proc.start()
        self._downloads[model_id] = proc
        await self._broadcast_models()
        try:
            while proc.is_alive():
                await asyncio.sleep(0.5)
                done = registry.downloaded_bytes(spec)
                await self._send("download.progress", DownloadProgressPayload(
                    model_id=model_id,
                    percent=min(100.0, done / spec.size_bytes * 100),
                    bytes_done=done, bytes_total=spec.size_bytes))
            cancelled = proc.exitcode is not None and proc.exitcode < 0
            if proc.exitcode != 0 and not cancelled:
                await self._send("model.error", {
                    "model_id": model_id,
                    "message": f"download failed (exit {proc.exitcode})"})
        finally:
            self._downloads.pop(model_id, None)
        await self._broadcast_models()

    def _cancel_download(self, model_id: str) -> None:
        proc = self._downloads.get(model_id)
        if proc is not None:
            proc.terminate()  # type: ignore[attr-defined]

    async def _activate_model(self, model_id: str) -> None:
        if self.state in ("recording", "processing"):
            await self._send("model.error", {
                "model_id": model_id,
                "message": "cannot switch model while dictating"})
            return
        if model_id == self.config.asr_model and self.state == "ready":
            return
        old_engine, self.engine = self.engine, None
        if old_engine is not None:
            old_engine.unload()
        self.config = self.config.model_copy(update={"asr_model": model_id})
        await self.load_model()
        if self.state == "ready":
            self.config.save()
        await self._broadcast_models()

    async def _delete_model(self, model_id: str) -> None:
        spec = registry.load_specs().get(model_id)
        if spec is None or model_id in self._downloads:
            return
        if model_id == self.config.asr_model:
            await self._send("model.error", {
                "model_id": model_id,
                "message": "cannot delete the active model"})
            return
        await asyncio.to_thread(registry.delete, spec)
        await self._broadcast_models()

    async def _start_recording(self) -> None:
        if self.state != "ready" or self.engine is None:
            await self._send("dictation.error", DictationErrorPayload(
                code="model_not_loaded", message="engine is not ready"))
            return
        self.recorder = Recorder(device=self.config.input_device,
                                 on_level=self._on_level)
        try:
            self.recorder.start()
        except Exception as exc:
            log.exception("audio device failed")
            self.recorder = None
            await self._send("dictation.error", DictationErrorPayload(
                code="audio_device_failed", message=str(exc)))
            return
        self.state = "recording"
        await self._send_status()

    def _on_level(self, rms: float) -> None:
        loop, ws = self._loop, self._ws
        now = time.monotonic()
        if loop is None or ws is None or now - self._last_level_sent < LEVEL_SEND_INTERVAL:
            return
        self._last_level_sent = now
        loop.call_soon_threadsafe(
            lambda: asyncio.ensure_future(self._send("audio.level", {"rms": rms})))

    async def _stop_recording(self) -> None:
        if self.recorder is None:
            return
        audio = self.recorder.stop()
        self.recorder = None
        self.state = "processing"
        await self._send_status()

        if duration_sec(audio) < self.config.min_recording_sec:
            await self._send("dictation.error", DictationErrorPayload(
                code="too_short", message="recording too short"))
            self.state = "ready"
            await self._send_status()
            return

        try:
            result = await asyncio.to_thread(self._run_pipeline, audio)
            await self._send("dictation.result", result)
        except NoSpeechError:
            await self._send("dictation.error", DictationErrorPayload(
                code="no_speech", message="no speech detected"))
        except Exception as exc:
            log.exception("pipeline failed")
            await self._send("dictation.error", DictationErrorPayload(
                code="asr_failed", message=str(exc)))
        finally:
            self.state = "ready"
            await self._send_status()

    def _run_pipeline(self, audio) -> DictationResultPayload:
        assert self.engine is not None
        vocabulary = self.storage.dictionary_terms()
        language_hint = None if self.config.language == "auto" else self.config.language

        asr_start = time.perf_counter()
        asr = self.engine.transcribe(audio, language_hint=language_hint,
                                     vocabulary=vocabulary)
        asr_ms = int((time.perf_counter() - asr_start) * 1000)
        if not asr.text.strip():
            raise NoSpeechError()

        fmt_start = time.perf_counter()
        formatted = apply_basic_rules(asr.text)
        fmt_ms = int((time.perf_counter() - fmt_start) * 1000)

        dictation_id = self.storage.add_dictation(
            raw=asr.text, formatted=formatted, language=asr.language,
            duration_sec=asr.duration_sec, asr_model=self.config.asr_model,
            fmt_model=self.config.fmt_model, guard_fallback=False,
            asr_ms=asr_ms, fmt_ms=fmt_ms)

        return DictationResultPayload(
            dictation_id=dictation_id, raw=asr.text, formatted=formatted,
            language=asr.language, duration_sec=asr.duration_sec,
            asr_ms=asr_ms, fmt_ms=fmt_ms, guard_fallback=False)

    def _cancel_recording(self) -> None:
        if self.recorder is not None:
            self.recorder.cancel()
            self.recorder = None

    async def _send(self, type_: str, payload, id_: str | None = None) -> None:
        if self._ws is not None:
            await self._ws.send(msg(type_, payload, id_))

    async def _send_status(self) -> None:
        await self._send("engine.status", EngineStatusPayload(
            device=self.device, asr_model=self.config.asr_model,
            fmt_model=self.config.fmt_model, state=self.state))


class NoSpeechError(Exception):
    pass


def _warmup_audio():
    """One second of silence: forces full encoder/decoder init so CUDA
    failures surface at load time, not on the first real dictation."""
    import numpy as np

    return np.zeros(16_000, dtype=np.float32)


async def amain() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--token", required=True)
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(name)s %(levelname)s %(message)s")

    import websockets

    server = EngineServer(EngineConfig.load(), args.token)
    async with websockets.serve(server.handle, "127.0.0.1", args.port):
        log.info("listening on ws://127.0.0.1:%d", args.port)
        await server.load_model()
        await asyncio.Future()


def main() -> None:
    asyncio.run(amain())


if __name__ == "__main__":
    main()
