"""Rule-based formatting used when the LLM formatter is disabled or unavailable
(docs/TZ.md §5.1 'режим без LLM') and as the guard fallback (§5.6)."""

from __future__ import annotations

_SENTENCE_END = (".", "!", "?", "…", ":", ";")


def apply_basic_rules(text: str) -> str:
    text = " ".join(text.split())
    return polish(text)


def polish(text: str) -> str:
    """Capitalize the first letter and ensure terminal punctuation without
    touching inner whitespace (paragraphs from the LLM must survive)."""
    text = text.strip()
    if not text:
        return text
    for i, ch in enumerate(text):
        if ch.isalpha():
            text = text[:i] + ch.upper() + text[i + 1:]
            break
    if not text.endswith(_SENTENCE_END):
        text += "."
    return text
