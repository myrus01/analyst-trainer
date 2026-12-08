"""CUPED: тесты проходят, когда src/cuped.py написан верно."""
import numpy as np
import pytest

from src.cuped import cuped, theta, variance_reduction

X = np.array([1, 2, 3, 4, 5.0])
Y = np.array([2, 4, 5, 4, 5.0])


def test_theta_and_adjustment():
    assert theta(Y, X) == pytest.approx(0.6)
    adjusted = cuped(Y, X)
    assert adjusted == pytest.approx([3.2, 4.6, 5.0, 3.4, 3.8])
    assert adjusted.mean() == pytest.approx(Y.mean())
    assert cuped(Y, X, theta_value=0.0) == pytest.approx(Y)


def test_variance_reduction_small_example():
    assert variance_reduction(Y, cuped(Y, X)) == pytest.approx(0.6)


def test_variance_reduction_equals_squared_correlation():
    rng = np.random.default_rng(5)
    x = rng.normal(0, 1, 20_000)
    y = 2 * x + rng.normal(0, 1, 20_000)
    reduction = variance_reduction(y, cuped(y, x))
    assert reduction == pytest.approx(np.corrcoef(x, y)[0, 1] ** 2, abs=1e-9)
    assert reduction == pytest.approx(0.8, abs=0.01)
