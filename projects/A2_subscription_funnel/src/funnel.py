"""Воронка подписочного приложения: шаги, конверсии, разрезы и динамика."""
from __future__ import annotations

import pandas as pd

STEPS = ["landing", "quiz_start", "quiz_complete", "paywall_view", "trial_start", "paid"]


def funnel_table(events: pd.DataFrame, steps: list[str] = STEPS) -> pd.DataFrame:
    """Воронка по уникальным пользователям.

    events: колонки user_id и step (остальные не нужны).
    Пользователь «дошёл до шага», если у него есть хотя бы одно событие этого шага;
    повторные события одного пользователя не считаются дважды.

    Возвращает DataFrame с индексом steps (в заданном порядке) и колонками:
      users           — число уникальных пользователей на шаге (int; шаг без событий — 0);
      conv_from_prev  — users / users предыдущего шага (у первого шага 1.0);
      conv_from_start — users / users первого шага.
    """
    raise NotImplementedError


def funnel_by(events: pd.DataFrame, by: str, steps: list[str] = STEPS) -> pd.DataFrame:
    """Воронка в разрезе сегмента: строки — значения колонки `by`, колонки — шаги (в порядке steps).

    Значение — число уникальных пользователей сегмента, дошедших до шага (int; нет событий — 0).
    Сегмент пользователя — значение `by` в его самом раннем событии (колонка ts): если позже
    у пользователя встречается другое значение, он остаётся в первом сегменте.
    """
    raise NotImplementedError


def weekly_conversion(events: pd.DataFrame, from_step: str, to_step: str) -> pd.Series:
    """Конверсия from_step → to_step по неделе входа.

    Неделя входа — понедельник (Timestamp без времени) недели первого события from_step пользователя.
    Значение — доля пользователей этой недели, у которых есть хотя бы одно событие to_step.
    Индекс — недели по возрастанию (имя индекса week), значения — float от 0 до 1.
    """
    raise NotImplementedError
