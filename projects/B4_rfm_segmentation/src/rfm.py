"""RFM-сегментация и признаки для кластеризации покупателей."""
from __future__ import annotations

import pandas as pd


def rfm_table(orders: pd.DataFrame, snapshot: pd.Timestamp) -> pd.DataFrame:
    """RFM по покупателям на дату snapshot.

    orders: колонки user_id, order_ts, amount — одна строка на заказ (фильтр статусов — до вызова).
    Учитываются только заказы строго раньше snapshot.
    Возвращает DataFrame с индексом user_id и колонками:
      recency   — полных дней от последнего заказа до snapshot (int);
      frequency — число заказов (int);
      monetary  — сумма amount (float).
    """
    raise NotImplementedError


def rfm_scores(values: pd.Series, bins: int = 5, higher_is_better: bool = True) -> pd.Series:
    """Баллы от 1 до bins по квантилям: чем лучше значение, тем выше балл.

    Одинаковые значения получают одинаковый балл. Если все значения различны и их число
    делится на bins, группы получаются равного размера. Для recency передавайте higher_is_better=False.
    Возвращает целочисленную Series с тем же индексом.
    """
    raise NotImplementedError


def prepare_features(rfm: pd.DataFrame, log: bool = True) -> pd.DataFrame:
    """Признаки для KMeans: при log=True — log1p всех колонок, затем стандартизация каждой колонки
    (среднее 0, стандартное отклонение 1). Индекс и колонки сохраняются.
    """
    raise NotImplementedError
