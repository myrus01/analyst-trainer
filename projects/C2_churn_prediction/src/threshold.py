"""Экономика удерживающей кампании и выбор порога модели."""
from __future__ import annotations

import numpy as np


def profit_at_threshold(y_true, proba, threshold: float, *, value_saved: float, contact_cost: float,
                        success_rate: float) -> float:
    """Ожидаемая прибыль кампании при пороге threshold.

    Контактируем всех с proba >= threshold, каждый контакт стоит contact_cost.
    Из контактированных реально уходящих (y_true = 1) удерживаем долю success_rate,
    каждый удержанный приносит value_saved:
        profit = TP * success_rate * value_saved - (TP + FP) * contact_cost.
    """
    raise NotImplementedError


def best_threshold(y_true, proba, thresholds=None, **economics) -> tuple[float, float]:
    """Порог с максимальной прибылью: (threshold, profit).

    thresholds по умолчанию — np.linspace(0, 1, 101). При равной прибыли — больший порог
    (меньше контактов). economics — value_saved, contact_cost, success_rate.
    """
    raise NotImplementedError
