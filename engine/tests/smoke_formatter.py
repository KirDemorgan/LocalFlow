"""Manual smoke test for the LLM formatter pipeline (model must be downloaded).
Usage: python -m tests.smoke_formatter
"""

import sys
import time

sys.stdout.reconfigure(encoding="utf-8")

from localflow_engine.formatter import dictionary as enforcer
from localflow_engine.formatter import guard
from localflow_engine.models.registry import create_formatter

CASES = [
    ("смешанная речь + транслит",
     "так посмотри логи докер композа и перезапусти контейнер с постгресом "
     "потом проверь что апи отвечает",
     ["docker compose", "PostgreSQL", "API"]),
    ("вопрос не должен получить ответ",
     "как установить докер на убунту",
     ["docker"]),
    ("паразиты и самоисправление",
     "ну короче встречаемся в пятницу точнее в субботу в три часа",
     []),
    ("голосовая команда",
     "первый пункт сделать бэкап с новой строки второй пункт обновить зависимости",
     []),
    ("абзацы в длинной диктовке",
     "сегодня обсудили архитектуру нового сервиса решили что будем использовать "
     "очередь сообщений для асинхронных задач теперь про базу данных миграции "
     "будем катать через алембик и нужно не забыть про индексы на таблице юзеров",
     ["Alembic"]),
]


def main() -> None:
    t0 = time.perf_counter()
    formatter = create_formatter("fmt-qwen3-1.7b", "cpu")
    print(f"formatter loaded in {time.perf_counter() - t0:.1f}s\n")

    for name, raw, terms in CASES:
        t0 = time.perf_counter()
        out = formatter.format(raw, dictionary=terms)
        ms = (time.perf_counter() - t0) * 1000
        raw_for_guard = enforcer.enforce(raw, terms)
        ok = guard.is_acceptable(raw_for_guard, out)
        final = enforcer.enforce(out, terms)
        print(f"=== {name} [{ms:.0f}ms, guard={'OK' if ok else 'REJECT'}]")
        print(f"  in : {raw}")
        print(f"  out: {final}\n")


if __name__ == "__main__":
    main()
