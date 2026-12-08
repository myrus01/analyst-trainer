"""Экономика порога: тесты проходят, когда src/threshold.py написан верно."""
import numpy as np
import pytest

from src.threshold import best_threshold, profit_at_threshold

Y = np.array([1, 1, 0, 1, 0, 0, 0, 1])
P = np.array([0.935, 0.815, 0.725, 0.645, 0.455, 0.335, 0.275, 0.125])
ECON = dict(value_saved=100.0, contact_cost=20.0, success_rate=0.5)


def test_profit_at_threshold():
    assert profit_at_threshold(Y, P, 0.5, **ECON) == pytest.approx(70)   # TP=3, FP=1
    assert profit_at_threshold(Y, P, 0.7, **ECON) == pytest.approx(40)   # TP=2, FP=1
    assert profit_at_threshold(Y, P, 0.0, **ECON) == pytest.approx(40)   # все: TP=4, FP=4
    assert profit_at_threshold(Y, P, 0.99, **ECON) == pytest.approx(0)   # никого


def test_best_threshold_default_grid():
    t, profit = best_threshold(Y, P, **ECON)
    assert profit == pytest.approx(70)
    assert t == pytest.approx(0.64)  # из равных по прибыли — наибольший порог


def test_best_threshold_custom_grid():
    t, profit = best_threshold(Y, P, thresholds=[0.2, 0.5, 0.7], **ECON)
    assert (t, profit) == pytest.approx((0.5, 70))
