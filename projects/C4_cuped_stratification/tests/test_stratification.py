"""Пост-стратификация: тесты проходят, когда src/stratification.py написан верно."""
import pandas as pd
import pytest

from src.stratification import stratified_diff


@pytest.fixture()
def df():
    rows = ([("A", "control", v) for v in (1, 2, 3)] + [("A", "test", v) for v in (2, 3, 4)]
            + [("B", "control", v) for v in (10, 12)] + [("B", "test", v) for v in (11, 13, 15)])
    return pd.DataFrame(rows, columns=["stratum", "group", "value"])


def test_sample_weights(df):
    diff, se = stratified_diff(df, "value", "group", "stratum")
    assert diff == pytest.approx(16 / 11)
    assert se == pytest.approx((247 / 363) ** 0.5)


def test_given_weights(df):
    diff, se = stratified_diff(df, "value", "group", "stratum", weights=pd.Series({"A": 0.5, "B": 0.5}))
    assert diff == pytest.approx(1.5)
    assert se == pytest.approx(0.75 ** 0.5)
