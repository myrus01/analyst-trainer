"""Офлайн-метрики качества рекомендаций: Precision@K, Recall@K, NDCG@K."""
from __future__ import annotations

from typing import Callable, Hashable, Sequence


def precision_at_k(recommended: Sequence[Hashable], relevant: set, k: int = 10) -> float:
    """Доля релевантных среди первых k рекомендаций: |top-k ∩ relevant| / k.

    Знаменатель — всегда k, даже если рекомендаций меньше.
    """
    raise NotImplementedError


def recall_at_k(recommended: Sequence[Hashable], relevant: set, k: int = 10) -> float:
    """Доля найденных релевантных: |top-k ∩ relevant| / |relevant|; пустой relevant — float('nan')."""
    raise NotImplementedError


def ndcg_at_k(recommended: Sequence[Hashable], relevant: set, k: int = 10) -> float:
    """NDCG@k с бинарной релевантностью.

    DCG = сумма по позициям i = 1..k (только релевантные): 1 / log2(i + 1);
    IDCG — DCG идеального списка из min(k, |relevant|) релевантных; NDCG = DCG / IDCG.
    Пустой relevant — float('nan').
    """
    raise NotImplementedError


def mean_metric(recs: dict, truth: dict, metric: Callable, k: int = 10) -> float:
    """Среднее metric(recs[user], truth[user], k) по пользователям truth с непустым множеством релевантных.

    Пользователь без рекомендаций в recs получает пустой список.
    """
    raise NotImplementedError
