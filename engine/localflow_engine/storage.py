from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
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

    def close(self) -> None:
        self._conn.close()
