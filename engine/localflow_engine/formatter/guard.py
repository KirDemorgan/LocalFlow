"""Anti-hallucination guard, docs/TZ.md §5.6: if the LLM lost or invented too
many words (answered a question, summarized, padded), fall back to raw text."""

from __future__ import annotations

import re

_WORD_RE = re.compile(r"[\w-]+", re.UNICODE)

_STOP_WORDS = frozenset("""
а бы в во вот да для до же и из или к ко на не ни но о об от по с со то у уж
the a an of to in on at is are was were be and or not it this that
""".split())

MAX_LOST_RATIO = 0.25
MAX_ADDED_RATIO = 0.25


def significant_words(text: str) -> set[str]:
    return {w.lower() for w in _WORD_RE.findall(text)
            if w.lower() not in _STOP_WORDS and len(w) > 1}


def is_acceptable(raw: str, formatted: str) -> bool:
    src = significant_words(raw)
    dst = significant_words(formatted)
    if not src:
        return bool(formatted.strip())
    if not dst:
        return False
    lost = len(src - dst) / len(src)
    added = len(dst - src) / len(dst)
    return lost <= MAX_LOST_RATIO and added <= MAX_ADDED_RATIO
