"""Загрузка данных: таблицы из data/raw/ и взаимодействия в едином формате для рекомендаций."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
RETAILROCKET = RAW / "retailrocket" / "events.csv"


def load(table: str, columns: list[str] | None = None) -> pd.DataFrame:
    """Читает data/raw/<table>.parquet (можно только нужные колонки)."""
    path = RAW / f"{table}.parquet"
    if not path.exists():
        raise FileNotFoundError(
            f"Нет файла {path.relative_to(ROOT)}. Сначала выполните: python data/get_data.py"
        )
    return pd.read_parquet(path, columns=columns)


def load_interactions(source: str = "auto") -> pd.DataFrame:
    """Взаимодействия в едином формате: user_id, item_id, ts, event — по возрастанию ts.

    source="retailrocket" — data/raw/retailrocket/events.csv (event: view / addtocart / transaction);
    source="synthetic"    — оплаченные заказы маркетплейса, orders × order_items (event = "purchase");
    source="auto"         — RetailRocket, если файл есть, иначе синтетика.
    """
    if source == "auto":
        source = "retailrocket" if RETAILROCKET.exists() else "synthetic"
    if source == "retailrocket":
        if not RETAILROCKET.exists():
            raise FileNotFoundError("Нет data/raw/retailrocket/events.csv — см. python data/get_data.py")
        raw = pd.read_csv(RETAILROCKET, usecols=["timestamp", "visitorid", "event", "itemid"])
        df = pd.DataFrame({
            "user_id": raw["visitorid"],
            "item_id": raw["itemid"],
            "ts": pd.to_datetime(raw["timestamp"], unit="ms"),
            "event": raw["event"],
        })
    elif source == "synthetic":
        orders = load("orders", ["order_id", "user_id", "order_ts", "status"])
        items = load("order_items", ["order_id", "product_id"])
        paid = orders[orders["status"] == "paid"].merge(items, on="order_id")
        df = pd.DataFrame({
            "user_id": paid["user_id"],
            "item_id": paid["product_id"],
            "ts": paid["order_ts"],
            "event": "purchase",
        })
    else:
        raise ValueError(f"source: 'auto', 'retailrocket' или 'synthetic', а не {source!r}")
    return df.sort_values("ts", kind="stable").reset_index(drop=True)
