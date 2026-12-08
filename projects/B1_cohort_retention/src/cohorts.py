"""Когортный анализ: когорты, матрица удержания, взвешенная кривая."""
from __future__ import annotations

import pandas as pd


def add_cohort(df: pd.DataFrame, user_col: str = "user_id", ts_col: str = "order_ts",
               freq: str = "M") -> pd.DataFrame:
    """Добавляет к событиям колонки cohort и period; исходный df не меняется.

    freq: 'M' — календарные месяцы, 'W' — недели с понедельника по воскресенье.
    cohort — начало периода первого события пользователя: первый день месяца или понедельник
             недели (Timestamp, время 00:00);
    period — номер периода события относительно когорты: 0 — период первого события,
             1 — следующий календарный период и т. д. (int).
    Фильтры (например, только оплаченные заказы) применяются до вызова.
    """
    raise NotImplementedError


def retention_matrix(df: pd.DataFrame, freq: str = "M", user_col: str = "user_id") -> pd.DataFrame:
    """Матрица удержания по результату add_cohort (с тем же freq).

    Строки — когорты по возрастанию, колонки — period 0, 1, …, максимальный (int).
    Значение — доля пользователей когорты с хотя бы одним событием в этом периоде (0..1),
    в period 0 — 1.0. Наступившие периоды без активности — 0.0; ещё не наступившие
    (начало когорты + period позже последнего периода, который есть в данных) — NaN.
    """
    raise NotImplementedError


def cohort_sizes(df: pd.DataFrame, user_col: str = "user_id") -> pd.Series:
    """Число уникальных пользователей в каждой когорте (индекс — cohort, по возрастанию)."""
    raise NotImplementedError


def weighted_retention(matrix: pd.DataFrame, sizes: pd.Series) -> pd.Series:
    """Средняя кривая удержания: для каждого period — среднее по когортам, взвешенное размерами.

    Учитываются только когорты, у которых ячейка наступила (не NaN). Индекс — period.
    """
    raise NotImplementedError
