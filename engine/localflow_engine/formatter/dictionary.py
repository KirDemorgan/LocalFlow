"""Deterministic dictionary enforcement, docs/TZ.md §5.4 level 3: fuzzy-replace
near-matches of user terms with their canonical spelling, including Cyrillic
transliterations of Latin terms («докер композ» -> docker compose).

Matching rule (tuned on tests/tune_similarity.py data): a candidate replaces
a term when its direct ratio is >= 90, or when both phonetically normalized
forms have ratio >= 80 AND their lengths differ by less than ~30%. The length
gate is what keeps «редиска»/Redis and «эффект»/useEffect from matching.
"""

from __future__ import annotations

import re

from rapidfuzz import fuzz

DIRECT_THRESHOLD = 90
NORMALIZED_THRESHOLD = 80
MIN_LEN_RATIO = 0.75
MAX_LEN_RATIO = 1.3
MAX_REPLACEMENTS_PER_TERM = 10

_TOKEN_RE = re.compile(r"[\w-]+", re.UNICODE)

_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "i", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "",
    "ы": "i", "ь": "", "э": "e", "ю": "u", "я": "a",
}

_PHONETIC = str.maketrans({"c": "k", "q": "k", "w": "v", "x": "ks",
                           "y": "i", "z": "s"})


def _normalize(text: str) -> str:
    text = text.lower()
    text = "".join(_TRANSLIT.get(ch, ch) for ch in text)
    text = text.replace("ph", "f").replace("ck", "k")
    text = text.translate(_PHONETIC)
    return re.sub(r"[^a-z0-9]", "", text)


def _matches(candidate: str, term: str) -> bool:
    if fuzz.ratio(candidate.lower(), term.lower()) >= DIRECT_THRESHOLD:
        return True
    cand_norm, term_norm = _normalize(candidate), _normalize(term)
    if not cand_norm or not term_norm:
        return False
    len_ratio = len(cand_norm) / len(term_norm)
    if not (MIN_LEN_RATIO <= len_ratio <= MAX_LEN_RATIO):
        return False
    return fuzz.ratio(cand_norm, term_norm) >= NORMALIZED_THRESHOLD


def _window_sizes(term: str) -> tuple[int, ...]:
    n = len(term.split())
    return tuple(sorted({max(1, n - 1), n, n + 1}))


def _replace_once(text: str, term: str) -> str | None:
    tokens = list(_TOKEN_RE.finditer(text))
    for i in range(len(tokens)):
        for size in _window_sizes(term):
            if i + size > len(tokens):
                continue
            start, end = tokens[i].start(), tokens[i + size - 1].end()
            candidate = text[start:end]
            if len(candidate) < 3 or term.lower() in candidate.lower():
                continue
            if _matches(candidate, term):
                return text[:start] + term + text[end:]
    return None


def enforce(text: str, terms: list[str]) -> str:
    for term in terms:
        for _ in range(MAX_REPLACEMENTS_PER_TERM):
            replaced = _replace_once(text, term)
            if replaced is None:
                break
            text = replaced
    return text
