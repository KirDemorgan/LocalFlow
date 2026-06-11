"""Model catalog: registry.json + download/activate/delete with progress.

Qwen3-ASR and GigaAM-v3 engines from docs/TZ.md §4.2 plug in here later:
add a registry.json entry and an `engine` branch in create_engine().
"""

from __future__ import annotations

import json
import shutil
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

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


def load_specs() -> dict[str, ModelSpec]:
    data = json.loads(_REGISTRY_PATH.read_text(encoding="utf-8"))
    specs = {}
    for m in data["models"]:
        specs[m["id"]] = ModelSpec(
            id=m["id"], name=m["name"], description=m["description"],
            engine=m["engine"], repo_id=m["repo_id"],
            size_bytes=m["size_bytes"], languages=m["languages"])
    return specs


def _repo_dir(spec: ModelSpec) -> Path:
    return models_dir() / f"models--{spec.repo_id.replace('/', '--')}"


def local_snapshot(spec: ModelSpec) -> Path | None:
    from huggingface_hub import snapshot_download

    try:
        path = snapshot_download(spec.repo_id, cache_dir=str(models_dir()),
                                 local_files_only=True)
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


def download(spec: ModelSpec, progress_cb: Callable[[int, int], None],
             poll_interval: float = 0.5) -> Path:
    """Blocking download with progress polling; call from a worker thread.
    progress_cb(bytes_done, bytes_total) is invoked every poll_interval."""
    from huggingface_hub import snapshot_download

    done = threading.Event()
    error: list[BaseException] = []
    result: list[str] = []

    def worker() -> None:
        try:
            result.append(snapshot_download(spec.repo_id,
                                            cache_dir=str(models_dir())))
        except BaseException as exc:
            error.append(exc)
        finally:
            done.set()

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    while not done.wait(timeout=poll_interval):
        progress_cb(downloaded_bytes(spec), spec.size_bytes)
    t.join()
    if error:
        raise error[0]
    progress_cb(spec.size_bytes, spec.size_bytes)
    return Path(result[0])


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
    raise ValueError(f"unknown engine: {spec.engine}")
