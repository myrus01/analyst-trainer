"""Юнит-экономика: тесты проходят, когда src/unit_economics.py написан верно."""
import math

import pandas as pd
import pytest

from src.unit_economics import cac, cumulative_revenue, decision, payback_day, roas


def test_cac_and_roas():
    assert cac(1000, 50) == pytest.approx(20)
    assert cac(1000, 0) == math.inf
    assert math.isnan(cac(0, 0))
    assert roas(1500, 1000) == pytest.approx(1.5)
    assert math.isnan(roas(100, 0))


@pytest.fixture()
def payments():
    return pd.DataFrame({
        "user_id": [1, 1, 2, 2, 4, 4, 9],
        "ts": pd.to_datetime([
            "2025-06-04 10:00", "2025-07-02 10:00",  # 1: день 3 и день 31
            "2025-06-13 12:00", "2025-06-14 08:00",  # 2: оплата ровно через 3 дня и возврат
            "2025-05-31 12:00", "2025-06-08 00:00",  # 4: платёж до старта и ровно через 7 дней
            "2025-06-05 00:00",                      # 9: нет в starts
        ]),
        "amount": [19.99, 19.99, 6.99, -6.99, 10.0, 25.0, 100.0],
    })


@pytest.fixture()
def starts():
    return pd.Series(pd.to_datetime(["2025-06-01 00:00", "2025-06-10 12:00", "2025-06-20 00:00", "2025-06-01 00:00"]),
                     index=pd.Index([1, 2, 3, 4], name="user_id"))


def test_cumulative_revenue(payments, starts):
    r7 = cumulative_revenue(payments, starts, 7)
    assert list(r7.index) == [1, 2, 3, 4]
    assert r7.tolist() == pytest.approx([19.99, 0.0, 0.0, 0.0])
    assert cumulative_revenue(payments, starts, 30).tolist() == pytest.approx([19.99, 0.0, 0.0, 25.0])
    assert cumulative_revenue(payments, starts, 35).tolist() == pytest.approx([39.98, 0.0, 0.0, 25.0])


def test_payback_day():
    revenue = pd.Series([5.0, 3.0, 0.0, 4.0, 10.0], index=range(5))
    assert payback_day(revenue, 12) == 3
    assert payback_day(revenue, 5) == 0
    assert payback_day(revenue, 0) == 0
    assert payback_day(revenue, 30) is None


RANK = {"stop": 0, "keep": 1, "scale": 2}
ROAS_GRID = [0.0, 0.05, 0.2, 0.5, 0.8, 1.0, 1.5, 3.0, 10.0]
PAYERS_GRID = [0, 5, 30, 200, 1000]


def test_decision_returns_known_values():
    for p in PAYERS_GRID:
        for r in ROAS_GRID:
            assert decision(r, p) in RANK, (r, p)


def test_decision_is_monotonic_in_roas():
    for p in PAYERS_GRID:
        ranks = [RANK[decision(r, p)] for r in ROAS_GRID]
        assert ranks == sorted(ranks), f"payers={p}: с ростом ROAS решение ухудшилось: {ranks}"


def test_decision_extremes():
    assert decision(10.0, 1000) == "scale"
    assert decision(0.05, 1000) == "stop"
