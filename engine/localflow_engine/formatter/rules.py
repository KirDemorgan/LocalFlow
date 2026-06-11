"""Rule-based formatting used when the LLM formatter is disabled or unavailable
(docs/TZ.md §5.1 'режим без LLM') and as the guard fallback (§5.6)."""

from __future__ import annotations

_SENTENCE_END = (".", "!", "?", "…", ":", ";")


def apply_basic_rules(text: str) -> str:
    text = " ".join(text.split())
    if not text:
        return text
    text = text[0].upper() + text[1:]
    if not text.endswith(_SENTENCE_END):
        text += "."
    return text
