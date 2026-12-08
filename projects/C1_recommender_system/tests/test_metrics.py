"""Метрики ранжирования на ручных примерах: тесты проходят, когда src/metrics.py написан верно."""
import math

import pytest

from src.metrics import mean_metric, ndcg_at_k, precision_at_k, recall_at_k

REC = [1, 2, 3, 4, 5]
REL = {2, 5, 9}


def test_precision():
    assert precision_at_k(REC, REL, 5) == pytest.approx(0.4)
    assert precision_at_k(REC, REL, 3) == pytest.approx(1 / 3)
    assert precision_at_k([1, 2], {1}, 10) == pytest.approx(0.1)  # знаменатель — k


def test_recall():
    assert recall_at_k(REC, REL, 5) == pytest.approx(2 / 3)
    assert recall_at_k(REC, REL, 1) == pytest.approx(0)
    assert math.isnan(recall_at_k(REC, set(), 5))


def test_ndcg():
    dcg = 1 / math.log2(3) + 1 / math.log2(6)
    idcg = 1 + 1 / math.log2(3) + 1 / math.log2(4)
    assert ndcg_at_k(REC, REL, 5) == pytest.approx(dcg / idcg)
    assert ndcg_at_k([2, 5, 9], REL, 3) == pytest.approx(1.0)
    assert ndcg_at_k([7, 8], REL, 2) == pytest.approx(0.0)
    assert ndcg_at_k([9, 1, 2], {9}, 3) == pytest.approx(1.0)  # IDCG по min(k, |relevant|)
    assert math.isnan(ndcg_at_k(REC, set(), 5))


def test_mean_metric():
    recs = {1: [10, 11], 2: [20, 21], 3: [30]}
    truth = {1: {10}, 2: {99}, 4: {40}, 5: set()}  # у 4 нет рекомендаций, у 5 нет релевантных
    assert mean_metric(recs, truth, precision_at_k, k=2) == pytest.approx((0.5 + 0 + 0) / 3)
