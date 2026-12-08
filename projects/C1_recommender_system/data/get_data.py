"""Данные для рекомендаций: RetailRocket, если он скачан, иначе синтетика Analyst Trainer.

RetailRocket recommender system dataset — https://www.kaggle.com/datasets/retailrocket/ecommerce-dataset
Лицензия CC BY-NC-SA 4.0: некоммерческое использование, указание авторства, производные работы —
под той же лицензией. Файлы датасета в репозиторий не коммитятся (data/raw/ в .gitignore).
"""
from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
RETAILROCKET = RAW / "retailrocket" / "events.csv"
SYNTHETIC = ["orders", "order_items", "products", "users"]

NO_RETAILROCKET = """
RetailRocket не найден (нужен файл data/raw/retailrocket/events.csv).
Скачать (нужен аккаунт Kaggle):
    https://www.kaggle.com/datasets/retailrocket/ecommerce-dataset
и положить events.csv в data/raw/retailrocket/ — или через Kaggle CLI:
    kaggle datasets download -d retailrocket/ecommerce-dataset -p data/raw/retailrocket --unzip
Лицензия CC BY-NC-SA 4.0: только некоммерческое использование с указанием авторства.

Пока датасета нет, используются синтетические покупки маркетплейса Analyst Trainer.
"""

NO_SYNTHETIC = """
Не нашёл Parquet-файлы синтетики: {missing}.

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


def copy_synthetic() -> bool:
    RAW.mkdir(parents=True, exist_ok=True)
    missing = [t for t in SYNTHETIC if not (RAW / f"{t}.parquet").exists()]
    if not missing:
        print("Синтетика уже в data/raw/:", ", ".join(SYNTHETIC))
        return True
    for src in sources():
        if all((src / f"{t}.parquet").exists() for t in missing):
            for t in missing:
                shutil.copy2(src / f"{t}.parquet", RAW / f"{t}.parquet")
                print(f"  {t}.parquet  <-  {src}")
            print("Готово: синтетика в data/raw/")
            return True
    print(NO_SYNTHETIC.format(missing=", ".join(missing)))
    return False


def main() -> int:
    if RETAILROCKET.exists():
        print("Найден RetailRocket: data/raw/retailrocket/events.csv — load_interactions() возьмёт его.")
        return 0
    print(NO_RETAILROCKET)
    return 0 if copy_synthetic() else 1


if __name__ == "__main__":
    sys.exit(main())
