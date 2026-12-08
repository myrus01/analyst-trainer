"""Функции когорт на маленьком примере: тесты проходят, когда src/cohorts.py написан верно."""
import numpy as np
import pandas as pd
import pytest

from src.cohorts import add_cohort, cohort_sizes, retention_matrix, weighted_retention

PAID = [
    (1, "2025-01-05 10:00"), (1, "2025-01-20 11:00"), (1, "2025-02-03 12:00"), (1, "2025-04-10 09:00"),
    (2, "2025-01-15 15:00"),
    (3, "2025-02-01 08:00"), (3, "2025-03-15 19:00"),
    (4, "2025-02-20 13:00"), (4, "2025-02-25 14:00"),
    (5, "2025-03-03 10:00"), (5, "2025-04-01 00:30"),
    (6, "2025-04-30 23:00"),
]
NAN = np.nan


@pytest.fixture()
def orders():
    df = pd.DataFrame(PAID, columns=["user_id", "order_ts"])
    df["order_ts"] = pd.to_datetime(df["order_ts"])
    return df


def months(index):
    return pd.to_datetime(pd.Series(index)).dt.strftime("%Y-%m").tolist()


def test_add_cohort_months(orders):
    before = orders.copy()
    out = add_cohort(orders)
    pd.testing.assert_frame_equal(orders, before)  # вход не меняется
    assert out["period"].tolist() == [0, 0, 1, 3, 0, 0, 1, 0, 0, 0, 1, 0]
    assert months(out["cohort"]) == ["2025-01"] * 5 + ["2025-02"] * 4 + ["2025-03"] * 2 + ["2025-04"]


def test_add_cohort_weeks():
    df = pd.DataFrame({"user_id": [7, 7, 7],
                       "order_ts": pd.to_datetime(["2025-06-01 10:00", "2025-06-02 09:00", "2025-06-15 12:00"])})
    out = add_cohort(df, freq="W")
    # 1 июня 2025 — воскресенье: неделя начинается в понедельник 26 мая
    assert pd.to_datetime(out["cohort"]).dt.strftime("%Y-%m-%d").tolist() == ["2025-05-26"] * 3
    assert out["period"].tolist() == [0, 1, 2]


def test_retention_matrix(orders):
    m = retention_matrix(add_cohort(orders))
    assert list(m.columns) == [0, 1, 2, 3]
    assert months(m.index) == ["2025-01", "2025-02", "2025-03", "2025-04"]
    expected = [
        [1.0, 0.5, 0.0, 0.5],
        [1.0, 0.5, 0.0, NAN],
        [1.0, 1.0, NAN, NAN],
        [1.0, NAN, NAN, NAN],
    ]
    np.testing.assert_allclose(m.to_numpy(dtype=float), expected, equal_nan=True)


def test_sizes_and_weighted_curve(orders):
    df = add_cohort(orders)
    sizes = cohort_sizes(df)
    assert sizes.tolist() == [2, 2, 1, 1]
    curve = weighted_retention(retention_matrix(df), sizes)
    assert list(curve.index) == [0, 1, 2, 3]
    assert curve.tolist() == pytest.approx([1.0, 0.6, 0.0, 0.5])
