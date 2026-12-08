"""RFM: тесты проходят, когда src/rfm.py написан верно."""
import numpy as np
import pandas as pd
import pytest

from src.rfm import prepare_features, rfm_scores, rfm_table


def test_rfm_table():
    orders = pd.DataFrame({
        "user_id": [1, 1, 2, 3, 3, 4, 4, 4],
        "order_ts": pd.to_datetime([
            "2025-12-29 18:00", "2025-11-01 10:00", "2025-06-15 12:00",
            "2025-12-31 00:00", "2026-01-05 10:00",  # 3: оба заказа не раньше snapshot
            "2025-12-30 23:59", "2025-12-30 10:00", "2025-01-01 09:00",
        ]),
        "amount": [100.0, 50.0, 30.0, 500.0, 20.0, 10.0, 20.0, 5.0],
    })
    t = rfm_table(orders, pd.Timestamp("2025-12-31")).sort_index()
    assert list(t.index) == [1, 2, 4]
    assert t["recency"].tolist() == [1, 198, 0]
    assert t["frequency"].tolist() == [2, 1, 3]
    assert t["monetary"].tolist() == pytest.approx([150.0, 30.0, 35.0])


@pytest.fixture()
def values():
    rng = np.random.default_rng(0)
    return pd.Series(rng.permutation(np.arange(100) * 1.5 + 3), index=np.arange(1000, 1100))


def test_scores_range_and_equal_groups(values):
    s = rfm_scores(values, bins=5)
    assert list(s.index) == list(values.index)
    assert pd.api.types.is_integer_dtype(s)
    assert s.min() == 1 and s.max() == 5
    assert s.value_counts().sort_index().tolist() == [20] * 5


def test_scores_monotonic(values):
    up = rfm_scores(values, bins=5)
    down = rfm_scores(values, bins=5, higher_is_better=False)
    order = values.sort_values().index
    assert up[order].is_monotonic_increasing
    assert down[order].is_monotonic_decreasing


def test_scores_ties():
    v = pd.Series([1, 1, 1, 1, 2, 3, 3, 10, 20, 20])
    s = rfm_scores(v, bins=4)
    for value in v.unique():
        assert s[v == value].nunique() == 1, f"разные баллы у одинаковых значений {value}"
    assert s.between(1, 4).all()
    assert s[v.sort_values().index].is_monotonic_increasing


@pytest.fixture()
def rfm():
    rng = np.random.default_rng(1)
    return pd.DataFrame({
        "recency": rng.integers(0, 365, 60),
        "frequency": rng.integers(1, 20, 60),
        "monetary": rng.lognormal(8, 1.2, 60),
    }, index=pd.Index(range(500, 560), name="user_id"))


def unit_std(col):
    return abs(col.std(ddof=0) - 1) < 1e-6 or abs(col.std(ddof=1) - 1) < 1e-6


@pytest.mark.parametrize("log", [True, False])
def test_features_are_standardized(rfm, log):
    x = prepare_features(rfm, log=log)
    assert list(x.columns) == list(rfm.columns)
    assert list(x.index) == list(rfm.index)
    for c in x.columns:
        assert abs(x[c].mean()) < 1e-9
        assert unit_std(x[c]), c


def test_features_keep_order_and_log_reduces_skew(rfm):
    with_log = prepare_features(rfm, log=True)
    without = prepare_features(rfm, log=False)
    for c in rfm.columns:
        assert with_log[c].rank().equals(rfm[c].rank()), c
        assert np.corrcoef(without[c], rfm[c])[0, 1] == pytest.approx(1)
    assert with_log["monetary"].skew() < without["monetary"].skew()
