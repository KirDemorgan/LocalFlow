"""Model catalog: registry.json + download/activate/delete with progress.

The GigaAM-v3 engine from docs/TZ.md §4.2 plugs in here later:
add a registry.json entry and an `engine` branch in create_engine().
"""

from __future__ import annotations

import json
import shutil
from dataclasses import dataclass
from pathlib import Path

from ..config import models_dir

_REGISTRY_PATH = Path(__file__).parent / "registry.json"


@dataclass(frozen=True)
class ModelSpec:
    id: str
    name: str
    description: str
    engine: str
    repo_id: str
    size_bytes: int
    languages: str
    category: str = "asr"
    file_pattern: str | None = None


def load_specs() -> dict[str, ModelSpec]:
    data = json.loads(_REGISTRY_PATH.read_text(encoding="utf-8"))
    specs = {}
    for m in data["models"]:
        specs[m["id"]] = ModelSpec(
            id=m["id"], name=m["name"], description=m["description"],
            engine=m["engine"], repo_id=m["repo_id"],
            size_bytes=m["size_bytes"], languages=m["languages"],
            category=m.get("category", "asr"),
            file_pattern=m.get("file_pattern"))
    return specs


def _repo_dir(spec: ModelSpec) -> Path:
    return models_dir() / f"models--{spec.repo_id.replace('/', '--')}"


def _allow_patterns(spec: ModelSpec) -> list[str] | None:
    return [spec.file_pattern] if spec.file_pattern else None


def local_snapshot(spec: ModelSpec) -> Path | None:
    from huggingface_hub import snapshot_download

    try:
        path = snapshot_download(spec.repo_id, cache_dir=str(models_dir()),
                                 local_files_only=True,
                                 allow_patterns=_allow_patterns(spec))
        return Path(path)
    except Exception:
        return None


def is_downloaded(spec: ModelSpec) -> bool:
    return local_snapshot(spec) is not None


def downloaded_bytes(spec: ModelSpec) -> int:
    repo = _repo_dir(spec)
    if not repo.exists():
        return 0
    return sum(f.stat().st_size for f in repo.rglob("*") if f.is_file())


def download_blocking(model_id: str) -> None:
    """Runs in a separate process so a download can be cancelled by
    terminating it; huggingface_hub resumes partial files on retry."""
    from huggingface_hub import snapshot_download

    spec = load_specs()[model_id]
    snapshot_download(spec.repo_id, cache_dir=str(models_dir()),
                      allow_patterns=_allow_patterns(spec))
    if spec.engine == "qwen3_asr":
        from ..asr import llama_runtime

        llama_runtime.ensure_server()


def delete(spec: ModelSpec) -> None:
    repo = _repo_dir(spec)
    if repo.exists():
        shutil.rmtree(repo)


def create_engine(model_id: str, device: str):
    specs = load_specs()
    spec = specs.get(model_id)
    if spec is None:
        raise ValueError(f"unknown model: {model_id}")
    if spec.engine == "faster_whisper":
        if device == "cuda":
            from ..config import enable_cuda_dlls

            enable_cuda_dlls()
        from faster_whisper import WhisperModel

        from ..asr.faster_whisper_engine import FasterWhisperEngine

        snapshot = local_snapshot(spec)
        source = str(snapshot) if snapshot else spec.repo_id
        engine = FasterWhisperEngine(model_id)
        compute_type = "float16" if device == "cuda" else "int8"
        engine._model = WhisperModel(
            source,
            device=device,
            compute_type=compute_type,
            download_root=str(models_dir()),
        )
        return engine
    if spec.engine == "qwen3_asr":
        if device == "cuda":
            from ..config import enable_cuda_dlls

            enable_cuda_dlls()
        from ..asr.qwen3_asr import Qwen3AsrEngine

        snapshot = local_snapshot(spec)
        if snapshot is None:
            raise RuntimeError(f"model not downloaded: {model_id}")
        engine = Qwen3AsrEngine(model_id)
        engine.load(snapshot, device)
        return engine
    raise ValueError(f"unknown engine: {spec.engine}")


def create_formatter(model_id: str, device: str):
    from ..formatter.llm_formatter import LlmFormatter

    spec = load_specs().get(model_id)
    if spec is None or spec.category != "formatter":
        raise ValueError(f"unknown formatter model: {model_id}")
    snapshot = local_snapshot(spec)
    if snapshot is None:
        raise RuntimeError(f"formatter model not downloaded: {model_id}")
    ggufs = sorted(snapshot.rglob("*.gguf"))
    if not ggufs:
        raise RuntimeError(f"no gguf file in snapshot of {model_id}")
    formatter = LlmFormatter(model_id)
    formatter.load(ggufs[0], device)
    return formatter
