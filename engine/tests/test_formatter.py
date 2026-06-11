from localflow_engine.formatter.dictionary import enforce
from localflow_engine.formatter.guard import is_acceptable
from localflow_engine.formatter.prompt import build_system_prompt


class TestGuard:
    def test_accepts_punctuation_only_changes(self):
        raw = "привет мир как дела запусти докер"
        formatted = "Привет, мир! Как дела? Запусти докер."
        assert is_acceptable(raw, formatted)

    def test_rejects_answer_instead_of_formatting(self):
        raw = "как установить докер на убунту"
        formatted = ("Чтобы установить Docker на Ubuntu, выполните apt-get "
                     "update, затем apt-get install docker.io, после чего "
                     "добавьте пользователя в группу docker.")
        assert not is_acceptable(raw, formatted)

    def test_rejects_truncation(self):
        raw = ("сегодня мы обсудили архитектуру проекта потом перешли к базе "
               "данных и закончили планированием спринта на следующую неделю")
        formatted = "Сегодня мы обсудили архитектуру проекта."
        assert not is_acceptable(raw, formatted)

    def test_rejects_empty_output(self):
        assert not is_acceptable("привет мир", "")

    def test_accepts_dictionary_replacement(self):
        # The pipeline compares against dictionary-enforced raw (server._format)
        raw = enforce("добавь обработчик в юз эффект", ["useEffect"])
        formatted = "Добавь обработчик в useEffect."
        assert is_acceptable(raw, formatted)


class TestDictionaryEnforce:
    def test_replaces_transliterated_term(self):
        text = "Запусти докер композ и посмотри логи."
        assert enforce(text, ["docker compose"]) == \
            "Запусти docker compose и посмотри логи."

    def test_replaces_misheard_latin_term(self):
        text = "Добавь use effect в компонент."
        assert enforce(text, ["useEffect"]) == "Добавь useEffect в компонент."

    def test_keeps_canonical_term(self):
        text = "Запусти docker compose сейчас."
        assert enforce(text, ["docker compose"]) == text

    def test_does_not_touch_unrelated_text(self):
        text = "Сегодня хорошая погода, пойдём гулять."
        assert enforce(text, ["docker compose", "Kubernetes"]) == text

    def test_kubernetes_transliteration(self):
        text = "Разверни это в кубернетес кластере."
        assert "Kubernetes" in enforce(text, ["Kubernetes"])

    def test_no_false_positive_on_similar_words(self):
        assert enforce("Купи редиску на рынке.", ["Redis"]) == \
            "Купи редиску на рынке."
        assert enforce("Это даст хороший эффект.", ["useEffect"]) == \
            "Это даст хороший эффект."

    def test_does_not_eat_neighbor_words(self):
        text = "Добавь use effect в компонент."
        result = enforce(text, ["useEffect"])
        assert result == "Добавь useEffect в компонент."
        assert enforce(result, ["useEffect"]) == result

    def test_empty_terms(self):
        assert enforce("текст", []) == "текст"


class TestPrompt:
    def test_includes_dictionary(self):
        p = build_system_prompt(["docker compose", "useEffect"])
        assert "docker compose, useEffect" in p

    def test_fillers_toggle(self):
        assert "слова-паразиты" in build_system_prompt([], True).lower()
        assert "не трогай" in build_system_prompt([], False)
