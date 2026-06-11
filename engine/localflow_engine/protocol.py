"""Wire protocol Electron <-> sidecar. Mirror of app/src/shared/protocol.ts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class Message(BaseModel):
    type: str
    id: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


class RecordingStartPayload(BaseModel):
    mode: Literal["hold", "toggle"] = "hold"


class AudioLevelPayload(BaseModel):
    rms: float


class DictationResultPayload(BaseModel):
    dictation_id: int
    raw: str
    formatted: str
    language: str
    duration_sec: float
    asr_ms: int
    fmt_ms: int
    guard_fallback: bool = False


class DictationErrorPayload(BaseModel):
    code: Literal[
        "no_speech",
        "too_short",
        "asr_failed",
        "audio_device_failed",
        "model_not_loaded",
        "internal",
    ]
    message: str


class EngineStatusPayload(BaseModel):
    device: Literal["cuda", "cpu"]
    asr_model: str | None
    fmt_model: str | None
    state: Literal["loading", "ready", "recording", "processing", "error"]


class ModelActionPayload(BaseModel):
    model_id: str


class DownloadProgressPayload(BaseModel):
    model_id: str
    percent: float
    bytes_done: int
    bytes_total: int


def msg(type_: str, payload: BaseModel | dict[str, Any] | None = None,
        id_: str | None = None) -> str:
    body = payload.model_dump() if isinstance(payload, BaseModel) else (payload or {})
    return Message(type=type_, id=id_, payload=body).model_dump_json()
