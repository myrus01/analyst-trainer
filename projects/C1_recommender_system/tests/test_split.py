"""Разбиение по времени: тесты проходят, когда src/split.py написан верно."""
import pandas as pd

from src.split import ground_truth, time_split, warm_users_only


def interactions():
    return pd.DataFrame({
        "user_id": [1, 1, 2, 3, 2, 2],
        "item_id": [10, 11, 10, 12, 13, 13],
        "ts": pd.to_datetime(["2025-05-01", "2025-06-02", "2025-05-20", "2025-06-01",
                              "2025-06-10", "2025-06-11"]),
    })


def test_time_split():
    df = interactions()
    train, test = time_split(df, pd.Timestamp("2025-06-01"))
    assert len(train) + len(test) == len(df)
    assert sorted(train["item_id"]) == [10, 10]
    assert test["ts"].min() == pd.Timestamp("2025-06-01")  # граница — в test


def test_warm_users_and_truth():
    train, test = time_split(interactions(), pd.Timestamp("2025-06-01"))
    warm = warm_users_only(train, test)
    assert sorted(warm["user_id"].unique()) == [1, 2]
    assert ground_truth(warm) == {1: {11}, 2: {13}}
