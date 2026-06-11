"""Anti-hallucination guard, docs/TZ.md §5.6: if the LLM lost or invented too
many words (answered a question, summarized, padded), fall back to raw text.

Lost and added words are first paired by phonetic similarity so legitimate
transliteration fixes («постгресом» -> PostgreSQL) and inflection changes do
not count as differences; filler words never count as lost."""

from __future__ import annotations

import re

from rapidfuzz import fuzz

from .dictionary import _normalize

_WORD_RE = re.compile(r"[\w-]+", re.UNICODE)

_STOP_WORDS = frozenset("""
а бы в во вот да для до же и из или к ко на не ни но о об от по с со то у уж
the a an of to in on at is are was were be and or not it this that
""".split())

_FILLERS = frozenset("""
ну короче эм эээ типа походу слушай блин значит вообщем вобщем
um uh like basically actually
""".split())

# Spoken formatting commands legitimately disappear from the output
# («первый пункт ... с новой строки» -> "1. ..."), so they never count
# as lost content.
_COMMAND_WORDS = frozenset("""
пункт пункта новой строки строка строки абзац абзаца запятая точка
двоеточие тире кавычки скобках скобки нумерованный список
первый второй третий четвёртый пятый первое второе третье
new line paragraph comma period quote
""".split())

MAX_LOST_RATIO = 0.4
MAX_ADDED_RATIO = 0.25
PAIR_THRESHOLD = 80


def significant_words(text: str) -> set[str]:
    return {w.lower() for w in _WORD_RE.findall(text)
            if w.lower() not in _STOP_WORDS and len(w) > 1}


def _pair_similar(lost: set[str], added: set[str]) -> None:
    for w in sorted(lost):
        w_norm = _normalize(w)
        for a in sorted(added):
            if fuzz.ratio(w_norm, _normalize(a)) >= PAIR_THRESHOLD:
                lost.discard(w)
                added.discard(a)
                break


def is_acceptable(raw: str, formatted: str) -> bool:
    src = significant_words(raw)
    dst = significant_words(formatted)
    if not src:
        return bool(formatted.strip())
    if not dst:
        return False
    lost = (src - dst) - _FILLERS - _COMMAND_WORDS
    added = dst - src
    _pair_similar(lost, added)
    return (len(lost) / len(src) <= MAX_LOST_RATIO
            and len(added) / len(dst) <= MAX_ADDED_RATIO)
