"""Threshold tuning helper for dictionary enforcement; not a pytest test."""
from localflow_engine.formatter.dictionary import _similarity

POSITIVE = [("докер композ", "docker compose"), ("юз эффект", "useEffect"),
            ("кубернетес", "Kubernetes"), ("гитхаб", "GitHub"),
            ("use effect", "useEffect"), ("постгрес", "PostgreSQL"),
            ("редис", "Redis"), ("тайпскрипт", "TypeScript")]
NEGATIVE = [("обработчик", "useEffect"), ("погода", "docker compose"),
            ("компонент", "Kubernetes"), ("команду", "Kubernetes"),
            ("композитор", "docker compose"), ("докажи", "docker compose"),
            ("эффективно", "useEffect"), ("гитара", "GitHub"),
            ("редиска", "Redis"), ("эффект", "useEffect")]

if __name__ == "__main__":
    print("POSITIVE (should replace):")
    for c, t in POSITIVE:
        print(f"  {_similarity(c, t):5.1f}  {c} -> {t}")
    print("NEGATIVE (must NOT replace):")
    for c, t in NEGATIVE:
        print(f"  {_similarity(c, t):5.1f}  {c} -> {t}")
