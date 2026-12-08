"""Пост-стратификация: оценка эффекта по стратам."""
from __future__ import annotations

import pandas as pd


def stratified_diff(df: pd.DataFrame, metric: str, group: str, strata: str,
                    control: str = "control", test: str = "test",
                    weights: pd.Series | None = None) -> tuple[float, float]:
    """Разница средних «тест − контроль» по стратам и её стандартная ошибка.

    w_s — доля страты s во всей выборке (обе группы) или weights (Series: страта → вес, сумма 1).
        diff = Σ_s w_s * (mean_test,s - mean_control,s)
        se   = sqrt(Σ_s w_s² * (var_test,s / n_test,s + var_control,s / n_control,s)), var с ddof=1.
    Возвращает (diff, se).
    """
    raise NotImplementedError
