"""Метка оттока на дату среза."""
from __future__ import annotations

import pandas as pd


def churn_label(orders: pd.DataFrame, cutoff: pd.Timestamp, horizon_days: int = 60,
                lookback_days: int = 90) -> pd.Series:
    """Метка оттока покупателей на дату cutoff.

    orders: колонки user_id, order_ts — только оплаченные заказы (фильтр — до вызова).
    Активные на cutoff — у кого есть заказ в [cutoff - lookback_days, cutoff).
    Отток (1) — у активного нет заказов в [cutoff, cutoff + horizon_days); иначе 0.
    Возвращает Series 0/1 (int) с индексом user_id активных пользователей по возрастанию.
    """
    raise NotImplementedError
