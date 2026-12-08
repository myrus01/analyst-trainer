"""Разбиение взаимодействий на train и test по времени."""
from __future__ import annotations

import pandas as pd


def time_split(df: pd.DataFrame, test_start, ts_col: str = "ts") -> tuple[pd.DataFrame, pd.DataFrame]:
    """train — взаимодействия строго раньше test_start, test — с test_start включительно."""
    raise NotImplementedError


def warm_users_only(train: pd.DataFrame, test: pd.DataFrame, user_col: str = "user_id") -> pd.DataFrame:
    """test только по пользователям, у которых есть хотя бы одно взаимодействие в train."""
    raise NotImplementedError


def ground_truth(test: pd.DataFrame, user_col: str = "user_id", item_col: str = "item_id") -> dict:
    """Словарь {user_id: множество item_id из test}."""
    raise NotImplementedError
