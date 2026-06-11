"""Quality harness (docs/TZ.md §11): runs ASR + formatter over eval/golden
and writes a markdown report with WER, term recall and format checks.

Usage (from engine/, venv active or via .venv\\Scripts\\python.exe):
    python ../eval/run_eval.py --asr whisper-large-v3-turbo --fmt fmt-qwen3-1.7b
    python ../eval/run_eval.py --asr whisper-small --fmt none
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import wave
from datetime import datetime
from pathlib import Path

import numpy as np

EVAL_DIR = Path(__file__).parent
sys.path.insert(0, str(EVAL_DIR.parent / "engine"))

from localflow_engine.formatter import dictionary as enforcer  # noqa: E402
from localflow_engine.formatter import guard  # noqa: E402
from localflow_engine.formatter.prompt import PROMPT_VERSION  # noqa: E402
from localflow_engine.formatter.rules import apply_basic_rules, polish  # noqa: E402
from localflow_engine.models import registry  # noqa: E402

CATEGORIES = ("ru", "en", "mixed", "commands", "dictionary")
_SENTENCE_END = (".", "!", "?", "…")


def load_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())
        audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if w.getnchannels() == 2:
            audio = audio.reshape(-1, 2).mean(axis=1)
    if rate != 16_000:
        idx = np.linspace(0, len(audio) - 1, int(len(audio) * 16_000 / rate))
        audio = np.interp(idx, np.arange(len(audio)), audio).astype(np.float32)
    return audio


def normalize_for_wer(text: str) -> str:
    text = re.sub(r"[^\w\s-]", " ", text.lower())
    return " ".join(text.split())


def term_recall(text: str, terms: list[str]) -> tuple[int, int]:
    found = sum(1 for t in terms if t.lower() in text.lower())
    return found, len(terms)


def format_checks(formatted: str) -> dict[str, bool]:
    stripped = formatted.strip()
    return {
        "starts_capital": bool(stripped) and stripped[0].isupper(),
        "ends_punct": stripped.endswith(_SENTENCE_END),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--asr", default="whisper-large-v3-turbo")
    parser.add_argument("--fmt", default="fmt-qwen3-1.7b",
                        help="formatter model id or 'none'")
    parser.add_argument("--device", default=None, choices=[None, "cuda", "cpu"])
    args = parser.parse_args()

    from localflow_engine.config import EngineConfig

    device = args.device or EngineConfig().resolve_device()
    print(f"device={device} asr={args.asr} fmt={args.fmt} "
          f"prompt_v{PROMPT_VERSION}")

    asr = registry.create_engine(args.asr, device)
    formatter = None
    if args.fmt != "none":
        formatter = registry.create_formatter(args.fmt, device)

    try:
        from jiwer import wer
    except ImportError:
        sys.exit("pip install jiwer (engine dev extras)")

    rows: list[dict] = []
    for category in CATEGORIES:
        for wav_path in sorted((EVAL_DIR / "golden" / category).glob("*.wav")):
            meta = json.loads(
                wav_path.with_suffix(".json").read_text(encoding="utf-8"))
            audio = load_wav(wav_path)
            terms = meta.get("terms", [])

            t0 = time.perf_counter()
            asr_result = asr.transcribe(audio, vocabulary=terms)
            asr_ms = (time.perf_counter() - t0) * 1000

            t0 = time.perf_counter()
            guard_fallback = False
            if formatter is not None:
                candidate = formatter.format(asr_result.text, dictionary=terms)
                raw_for_guard = enforcer.enforce(asr_result.text, terms)
                if candidate and guard.is_acceptable(raw_for_guard, candidate):
                    formatted = polish(candidate)
                else:
                    formatted = apply_basic_rules(asr_result.text)
                    guard_fallback = True
            else:
                formatted = apply_basic_rules(asr_result.text)
            formatted = enforcer.enforce(formatted, terms)
            fmt_ms = (time.perf_counter() - t0) * 1000

            case_wer = wer(normalize_for_wer(meta["text_raw"]),
                           normalize_for_wer(asr_result.text))
            found, total = term_recall(formatted, terms)
            checks = format_checks(formatted)
            rows.append({
                "case": f"{category}/{wav_path.stem}", "wer": case_wer,
                "terms_found": found, "terms_total": total,
                "guard_fallback": guard_fallback, **checks,
                "asr_ms": asr_ms, "fmt_ms": fmt_ms,
                "formatted": formatted,
                "expected": meta["text_formatted"],
            })
            print(f"  {category}/{wav_path.stem}: WER={case_wer:.2f} "
                  f"terms={found}/{total} guard={'FB' if guard_fallback else 'ok'}")

    if not rows:
        sys.exit("golden set is empty — record cases first "
                 "(see eval/golden/README.md)")

    report = build_report(args, device, rows)
    reports_dir = EVAL_DIR / "reports"
    reports_dir.mkdir(exist_ok=True)
    out = reports_dir / (
        f"{datetime.now():%Y%m%d-%H%M}-{args.asr}-{args.fmt}.md")
    out.write_text(report, encoding="utf-8")
    print(f"\nreport: {out}")


def build_report(args, device: str, rows: list[dict]) -> str:
    n = len(rows)
    avg_wer = sum(r["wer"] for r in rows) / n
    terms_total = sum(r["terms_total"] for r in rows)
    terms_found = sum(r["terms_found"] for r in rows)
    lines = [
        f"# Eval: {args.asr} + {args.fmt} (prompt v{PROMPT_VERSION})",
        f"\n{datetime.now():%Y-%m-%d %H:%M} · device={device} · cases={n}\n",
        f"- **avg WER (raw):** {avg_wer:.3f}",
        f"- **term recall:** {terms_found}/{terms_total}"
        + (f" ({terms_found / terms_total:.0%})" if terms_total else ""),
        f"- **guard fallbacks:** {sum(r['guard_fallback'] for r in rows)}/{n}",
        f"- **starts capital:** {sum(r['starts_capital'] for r in rows)}/{n}",
        f"- **ends punct:** {sum(r['ends_punct'] for r in rows)}/{n}",
        f"- **avg ASR ms:** {sum(r['asr_ms'] for r in rows) / n:.0f}",
        f"- **avg FMT ms:** {sum(r['fmt_ms'] for r in rows) / n:.0f}",
        "\n## Cases\n",
        "| case | WER | terms | guard | got | expected |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        got = r["formatted"].replace("\n", "⏎").replace("|", "\\|")
        exp = r["expected"].replace("\n", "⏎").replace("|", "\\|")
        lines.append(
            f"| {r['case']} | {r['wer']:.2f} | "
            f"{r['terms_found']}/{r['terms_total']} | "
            f"{'FB' if r['guard_fallback'] else 'ok'} | {got} | {exp} |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    main()
