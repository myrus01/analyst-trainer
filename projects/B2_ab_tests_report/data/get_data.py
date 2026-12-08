"""Кладёт таблицы проекта в data/raw/.

Данные — синтетические датасеты Analyst Trainer (генератор data-gen/, фиксированный seed
в config.yaml). Скрипт ищет готовые Parquet-файлы:
  1) в папке из переменной окружения ANALYST_TRAINER_DATA;
  2) в ../../app/public/data — если проект лежит внутри репозитория тренажёра.
"""
from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

TABLES = ["ab_assignments", "orders", "order_items", "users", "sub_ab_assignments", "subscriptions", "payments"]

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"

HELP = """
Не нашёл Parquet-файлы: {missing}.

Данные генерируются в репозитории Analyst Trainer:
    make data
    (без make: cd data-gen && python generate_marketplace.py && python generate_subscriptions.py)

Затем укажите папку с файлами и запустите скрипт ещё раз:
    ANALYST_TRAINER_DATA=/путь/к/app/public/data python data/get_data.py
    PowerShell: $env:ANALYST_TRAINER_DATA = "C:\\путь\\к\\app\\public\\data"; python data/get_data.py
"""


def sources() -> list[Path]:
    found = []
    env = os.environ.get("ANALYST_TRAINER_DATA")
    if env:
        found.append(Path(env))
    found.append(ROOT.parent.parent / "app" / "public" / "data")
    return found


def copy_tables(tables: list[str]) -> bool:
    """Копирует недостающие таблицы из первого источника, где есть все; False — не нашлось."""
    RAW.mkdir(parents=True, exist_ok=True)
    missing = [t for t in tables if not (RAW / f"{t}.parquet").exists()]
    if not missing:
        print("Все таблицы уже в data/raw/:", ", ".join(tables))
        return True
    for src in sources():
        if all((src / f"{t}.parquet").exists() for t in missing):
            for t in missing:
                shutil.copy2(src / f"{t}.parquet", RAW / f"{t}.parquet")
                print(f"  {t}.parquet  <-  {src}")
            print("Готово: таблицы в data/raw/")
            return True
    print(HELP.format(missing=", ".join(missing)))
    return False


def main() -> int:
    return 0 if copy_tables(TABLES) else 1


if __name__ == "__main__":
    sys.exit(main())
