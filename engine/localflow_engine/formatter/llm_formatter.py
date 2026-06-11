from __future__ import annotations

import logging
import re
from pathlib import Path

from .prompt import FEW_SHOT, build_system_prompt

log = logging.getLogger("localflow.formatter")

_THINK_RE = re.compile(r"<think>.*?</think>\s*", re.DOTALL)


class LlmFormatter:
    def __init__(self, model_id: str) -> None:
        self.model_id = model_id
        self._llm = None

    def load(self, model_path: Path, device: str) -> None:
        from llama_cpp import Llama

        self._llm = Llama(
            model_path=str(model_path),
            n_ctx=8192,
            n_gpu_layers=-1 if device == "cuda" else 0,
            verbose=False,
        )

    def unload(self) -> None:
        self._llm = None

    @property
    def loaded(self) -> bool:
        return self._llm is not None

    def format(self, raw: str, *, dictionary: list[str],
               remove_fillers: bool = True) -> str:
        if self._llm is None:
            raise RuntimeError("formatter model not loaded")
        input_tokens = len(self._llm.tokenize(raw.encode("utf-8")))
        messages: list[dict] = [
            {"role": "system",
             "content": build_system_prompt(dictionary, remove_fillers)},
        ]
        for shot_user, shot_assistant in FEW_SHOT:
            messages.append({"role": "user", "content": shot_user})
            messages.append({"role": "assistant", "content": shot_assistant})
        messages.append({"role": "user", "content": f"<<<\n{raw}\n>>>"})
        response = self._llm.create_chat_completion(
            messages=messages,
            temperature=0.0,
            max_tokens=input_tokens * 2 + 128,
        )
        text = response["choices"][0]["message"]["content"] or ""
        text = _THINK_RE.sub("", text).strip()
        if text.startswith("<<<"):
            text = text.strip("<>").strip()
        return text.removesuffix(">>>").strip()
