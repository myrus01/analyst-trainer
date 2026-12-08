"""Загрузка таблиц из data/raw/ — их кладёт туда `python data/get_data.py`."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"


def load(table: str, columns: list[str] | None = None) -> pd.DataFrame:
    """Читает data/raw/<table>.parquet (можно только нужные колонки)."""
    path = RAW / f"{table}.parquet"
    if not path.exists():
        raise FileNotFoundError(
            f"Нет файла {path.relative_to(ROOT)}. Сначала выполните: python data/get_data.py"
        )
    return pd.read_parquet(path, columns=columns)
