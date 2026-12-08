"""Размер выборки и длительность теста."""
from __future__ import annotations


def sample_size_per_group(sigma: float, mde: float, alpha: float = 0.05, power: float = 0.8) -> int:
    """Размер каждой из двух равных групп для сравнения средних (нормальное приближение):
        n = 2 * (z_{1-alpha/2} + z_{power})² * sigma² / mde², с округлением вверх.
    """
    raise NotImplementedError


def duration_days(n_per_group: int, daily_users: float, groups: int = 2, traffic_share: float = 1.0) -> int:
    """Сколько дней набирать выборку: ceil(n_per_group * groups / (daily_users * traffic_share))."""
    raise NotImplementedError
