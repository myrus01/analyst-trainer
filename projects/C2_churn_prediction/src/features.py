"""Признаки покупателей на дату среза — проектируются самостоятельно."""
from __future__ import annotations

import pandas as pd


def build_features(tables: dict[str, pd.DataFrame], cutoff: pd.Timestamp, users: pd.Index) -> pd.DataFrame:
    """Признаки на дату cutoff для пользователей users.

    tables — словарь таблиц: 'users', 'orders', 'order_items', 'events', 'support_tickets'
    (какие из них использовать — решаете сами).
    Можно использовать только данные строго раньше cutoff: события, заказы и обращения
    с отметкой времени >= cutoff, а также пользователи, зарегистрированные позже, не должны
    влиять на признаки.
    Возвращает DataFrame с индексом users (тот же порядок) и только числовыми, булевыми
    или категориальными колонками.
    """
    raise NotImplementedError
