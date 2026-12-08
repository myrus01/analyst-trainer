"""Юнит-экономика рекламных креативов: CAC, ROAS, выручка на пользователя, окупаемость, правило решения."""
from __future__ import annotations

import pandas as pd


def cac(spend: float, payers: int) -> float:
    """Стоимость привлечения платящего пользователя: spend / payers.

    payers == 0: float('inf'), если spend > 0; float('nan'), если spend == 0.
    """
    raise NotImplementedError


def roas(revenue: float, spend: float) -> float:
    """Return on ad spend: revenue / spend; при spend == 0 — float('nan')."""
    raise NotImplementedError


def cumulative_revenue(payments: pd.DataFrame, starts: pd.Series, horizon_days: float) -> pd.Series:
    """Чистая выручка каждого пользователя за первые horizon_days дней с момента старта.

    payments: колонки user_id, ts, amount (возвраты — отрицательные суммы);
    starts:   Series user_id → момент старта (Timestamp), например первый визит на лендинг.
    Учитываются платежи с 0 <= ts - start < horizon_days дней; платежи пользователей не из starts
    игнорируются. Возвращает Series с индексом starts.index (тот же порядок); у кого нет
    платежей в окне — 0.0.
    """
    raise NotImplementedError


def payback_day(revenue_by_day: pd.Series, cac_value: float) -> int | None:
    """Первый день, когда накопленная выручка на пользователя покрывает CAC.

    revenue_by_day: индекс — номер дня жизни 0, 1, 2, … по возрастанию, значение — выручка на
    пользователя за этот день (не накопленная). Возвращает минимальный день d, при котором сумма
    за дни 0..d >= cac_value, или None, если на горизонте не окупилось.
    """
    raise NotImplementedError


def decision(roas_value: float, payers: int) -> str:
    """Еженедельное решение по креативу: 'scale', 'keep' или 'stop'.

    Логику и пороги придумываете сами и обосновываете в ноутбуке 03_decision_rule:
    через окупаемость, горизонт LTV и шум при малом числе платящих.
    Тесты проверяют только здравый смысл: ответ — одно из трёх значений; с ростом ROAS решение
    не ухудшается; очень высокий ROAS при большом числе платящих — 'scale'; ROAS около нуля
    при большом числе платящих — 'stop'.
    """
    raise NotImplementedError
