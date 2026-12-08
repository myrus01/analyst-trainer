"""Декомпозиция изменения конверсии: сегменты, эффекты доли и структуры, аномалии, потери."""
from __future__ import annotations

import pandas as pd


def rate_by(df: pd.DataFrame, by: str | list[str], num: str, den: str) -> pd.DataFrame:
    """Числитель, знаменатель и доля по сегментам.

    df — строки с колонками сегмента (by), num и den, например день × платформа: purchases, checkouts.
    Возвращает DataFrame с индексом — значения сегмента и колонками:
      den, num — суммы по сегменту; rate = num / den; share = den / сумма den по всем сегментам.
    """
    raise NotImplementedError


def mix_rate_decomposition(base: pd.DataFrame, current: pd.DataFrame) -> pd.DataFrame:
    """Разложение изменения общей доли на эффект доли (rate) и эффект структуры (mix).

    base, current — результаты rate_by за базовый и текущий периоды (колонки den, num, rate, share).
    Сегмент, которого нет в одном из периодов, считается в нём с den = num = 0, rate = 0, share = 0.
    Для каждого сегмента s:
        rate_effect = share_base[s] * (rate_cur[s] - rate_base[s])
        mix_effect  = (share_cur[s] - share_base[s]) * rate_cur[s]
        total       = rate_effect + mix_effect
    Сумма total по сегментам равна изменению общей доли (num_cur / den_cur - num_base / den_base).
    Возвращает DataFrame с индексом — объединение сегментов и колонками rate_effect, mix_effect, total.
    """
    raise NotImplementedError


def lost_conversions(den_current, rate_expected, num_current):
    """Потерянные конверсии: ожидаемые при «нормальной» доле минус фактические.

    den_current * rate_expected - num_current; работает и с числами, и с выровненными Series.
    """
    raise NotImplementedError


def flag_anomalies(series: pd.Series, window: int = 14, threshold: float = 3.0) -> pd.Series:
    """Аномальные точки ряда по скользящей медиане и MAD.

    Для точки t берутся `window` предыдущих значений (t - window … t - 1, без самой точки):
        med = медиана, mad = медиана |x - med|.
    Точка аномальна, если |x_t - med| > threshold * 1.4826 * mad; если mad == 0 — если x_t != med.
    Первые `window` точек — False. Возвращает bool Series с тем же индексом.
    """
    raise NotImplementedError
