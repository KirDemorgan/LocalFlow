from __future__ import annotations

import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .config import app_data_dir

_SCHEMA = """
CREATE TABLE IF NOT EXISTS dictations (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  formatted_text TEXT NOT NULL,
  language TEXT,
  duration_sec REAL,
  words INTEGER,
  wpm REAL,
  app_name TEXT,
  asr_model TEXT,
  fmt_model TEXT,
  guard_fallback INTEGER DEFAULT 0,
  asr_ms INTEGER,
  fmt_ms INTEGER
);
CREATE VIRTUAL TABLE IF NOT EXISTS dictations_fts
  USING fts5(formatted_text, content=dictations, content_rowid=id);
CREATE TRIGGER IF NOT EXISTS dictations_ai AFTER INSERT ON dictations BEGIN
  INSERT INTO dictations_fts(rowid, formatted_text)
  VALUES (new.id, new.formatted_text);
END;
CREATE TABLE IF NOT EXISTS dictionary (
  id INTEGER PRIMARY KEY,
  term TEXT UNIQUE NOT NULL,
  aliases TEXT,
  created_at TEXT,
  usage_count INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS snippets (
  id INTEGER PRIMARY KEY,
  trigger TEXT UNIQUE NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT,
  usage_count INTEGER DEFAULT 0
);
"""


class Storage:
    def __init__(self, db_path: Path | None = None) -> None:
        self._path = db_path or app_data_dir() / "localflow.db"
        self._conn = sqlite3.connect(self._path, check_same_thread=False)
        self._conn.executescript(_SCHEMA)
        self._conn.commit()

    def add_dictation(self, *, raw: str, formatted: str, language: str,
                      duration_sec: float, asr_model: str, fmt_model: str | None,
                      guard_fallback: bool, asr_ms: int, fmt_ms: int) -> int:
        words = len(formatted.split())
        wpm = words / (duration_sec / 60) if duration_sec > 0 else 0.0
        cur = self._conn.execute(
            """INSERT INTO dictations
               (created_at, raw_text, formatted_text, language, duration_sec,
                words, wpm, asr_model, fmt_model, guard_fallback, asr_ms, fmt_ms)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (datetime.now(timezone.utc).isoformat(), raw, formatted, language,
             duration_sec, words, wpm, asr_model, fmt_model,
             int(guard_fallback), asr_ms, fmt_ms),
        )
        self._conn.commit()
        return int(cur.lastrowid)

    def annotate_app(self, dictation_id: int, app_name: str) -> None:
        self._conn.execute("UPDATE dictations SET app_name=? WHERE id=?",
                           (app_name, dictation_id))
        self._conn.commit()

    def dictionary_terms(self, limit: int = 50) -> list[str]:
        rows = self._conn.execute(
            "SELECT term FROM dictionary ORDER BY usage_count DESC LIMIT ?",
            (limit,)).fetchall()
        return [r[0] for r in rows]

    def list_terms(self) -> list[dict]:
        rows = self._conn.execute(
            "SELECT term, usage_count, created_at FROM dictionary "
            "ORDER BY created_at DESC").fetchall()
        return [{"term": r[0], "usage_count": r[1], "created_at": r[2]}
                for r in rows]

    def add_term(self, term: str) -> None:
        term = term.strip()
        if not term:
            return
        self._conn.execute(
            "INSERT OR IGNORE INTO dictionary (term, created_at) VALUES (?, ?)",
            (term, datetime.now(timezone.utc).isoformat()))
        self._conn.commit()

    def remove_term(self, term: str) -> None:
        self._conn.execute("DELETE FROM dictionary WHERE term = ?", (term,))
        self._conn.commit()

    def list_dictations(self, *, query: str = "", limit: int = 100) -> list[dict]:
        if query.strip():
            fts_query = " ".join(f'"{w}"*' for w in query.split())
            rows = self._conn.execute(
                """SELECT d.id, d.created_at, d.formatted_text, d.language,
                          d.duration_sec, d.words, d.wpm, d.app_name,
                          d.guard_fallback, d.asr_ms, d.fmt_ms
                   FROM dictations_fts f JOIN dictations d ON d.id = f.rowid
                   WHERE dictations_fts MATCH ? ORDER BY d.id DESC LIMIT ?""",
                (fts_query, limit)).fetchall()
        else:
            rows = self._conn.execute(
                """SELECT id, created_at, formatted_text, language, duration_sec,
                          words, wpm, app_name, guard_fallback, asr_ms, fmt_ms
                   FROM dictations ORDER BY id DESC LIMIT ?""",
                (limit,)).fetchall()
        keys = ("id", "created_at", "formatted_text", "language", "duration_sec",
                "words", "wpm", "app_name", "guard_fallback", "asr_ms", "fmt_ms")
        return [dict(zip(keys, r)) for r in rows]

    def delete_dictation(self, dictation_id: int) -> None:
        self._conn.execute(
            "INSERT INTO dictations_fts(dictations_fts, rowid, formatted_text) "
            "SELECT 'delete', id, formatted_text FROM dictations WHERE id = ?",
            (dictation_id,))
        self._conn.execute("DELETE FROM dictations WHERE id = ?", (dictation_id,))
        self._conn.commit()

    def clear_dictations(self) -> None:
        self._conn.execute("DELETE FROM dictations")
        self._conn.execute(
            "INSERT INTO dictations_fts(dictations_fts) VALUES ('rebuild')")
        self._conn.commit()

    def stats(self) -> dict:
        row = self._conn.execute(
            """SELECT COALESCE(SUM(words), 0),
                      COALESCE(SUM(CASE WHEN date(created_at) = date('now')
                                        THEN words END), 0),
                      COALESCE(SUM(CASE WHEN created_at >= datetime('now', '-7 days')
                                        THEN words END), 0),
                      COALESCE(AVG(CASE WHEN duration_sec > 1 THEN wpm END), 0),
                      COUNT(*)
               FROM dictations""").fetchone()
        days = [r[0] for r in self._conn.execute(
            "SELECT DISTINCT date(created_at) FROM dictations "
            "ORDER BY 1 DESC LIMIT 366").fetchall()]
        return {
            "words_total": row[0], "words_today": row[1], "words_week": row[2],
            "avg_wpm": round(row[3], 1), "dictations_total": row[4],
            "streak_days": _streak(days),
        }

    def close(self) -> None:
        self._conn.close()


def _streak(day_strings: list[str], today: date | None = None) -> int:
    """Consecutive days with >= 1 dictation, counting back from today or
    yesterday (an empty today does not break yesterday's streak)."""
    days = {date.fromisoformat(d) for d in day_strings}
    today = today or datetime.now().date()
    current = today if today in days else today - timedelta(days=1)
    streak = 0
    while current in days:
        streak += 1
        current -= timedelta(days=1)
    return streak
