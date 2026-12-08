"""Статистика для A/B-тестов: SRM, z-тест долей, тест Уэлча, бутстрап."""
from __future__ import annotations

from typing import Callable

import numpy as np


def srm_check(n_control: int, n_test: int, expected_test_share: float = 0.5) -> tuple[float, float]:
    """Sample Ratio Mismatch: хи-квадрат согласия фактического сплита с плановым (1 степень свободы).

    Возвращает (chi2, p_value).
    """
    raise NotImplementedError


def two_proportion_ztest(x_control: int, n_control: int, x_test: int, n_test: int,
                         alpha: float = 0.05) -> dict[str, float]:
    """Сравнение долей «тест − контроль».

    Возвращает словарь:
      diff            — p_test - p_control;
      z, p_value      — z-статистика с объединённой (pooled) долей и двусторонний p-value;
      ci_low, ci_high — (1 - alpha) ДИ разницы, нормальное приближение без объединения (Wald).
    """
    raise NotImplementedError


def welch_ttest(control: np.ndarray, test: np.ndarray, alpha: float = 0.05) -> dict[str, float]:
    """Сравнение средних «тест − контроль» без предположения о равенстве дисперсий.

    Возвращает словарь: diff (mean_test - mean_control), t, p_value (двусторонний),
    df (степени свободы Уэлча–Саттертуэйта), ci_low, ci_high ((1 - alpha) ДИ разницы по t-распределению).
    Дисперсии выборок — с ddof=1.
    """
    raise NotImplementedError


def bootstrap_ci(control: np.ndarray, test: np.ndarray, stat: Callable = np.mean,
                 n_boot: int = 10_000, alpha: float = 0.05, seed: int = 0) -> tuple[float, float]:
    """Перцентильный бутстрап-ДИ для stat(test) - stat(control).

    Группы ресемплируются независимо, с возвращением, в исходных размерах.
    Результат детерминирован при одинаковом seed. Возвращает (low, high).
    """
    raise NotImplementedError
