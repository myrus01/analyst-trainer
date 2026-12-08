"""CUPED: снижение дисперсии метрики эксперимента с помощью ковариаты из предпериода."""
from __future__ import annotations

import numpy as np


def theta(y, x) -> float:
    """Коэффициент CUPED: cov(y, x) / var(x) — с одинаковым ddof в числителе и знаменателе."""
    raise NotImplementedError


def cuped(y, x, theta_value: float | None = None) -> np.ndarray:
    """Скорректированная метрика: y - theta * (x - mean(x)).

    theta_value по умолчанию — theta(y, x) по тем же данным. Среднее y не меняется.
    """
    raise NotImplementedError


def variance_reduction(y, y_adjusted) -> float:
    """Доля снижения дисперсии: 1 - var(y_adjusted) / var(y)."""
    raise NotImplementedError
