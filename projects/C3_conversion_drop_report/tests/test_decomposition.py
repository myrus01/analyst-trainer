"""Декомпозиция и аномалии: тесты проходят, когда src/decomposition.py написан верно."""
import pandas as pd
import pytest

from src.decomposition import flag_anomalies, lost_conversions, mix_rate_decomposition, rate_by


def test_rate_by():
    df = pd.DataFrame({
        "day": ["2025-08-01", "2025-08-01", "2025-08-02", "2025-08-02"],
        "platform": ["android", "ios", "android", "ios"],
        "checkouts": [100, 50, 120, 30],
        "purchases": [60, 35, 66, 21],
    })
    r = rate_by(df, "platform", num="purchases", den="checkouts")
    assert r.loc["android", "den"] == 220 and r.loc["android", "num"] == 126
    assert r.loc["android", "rate"] == pytest.approx(126 / 220)
    assert r.loc["ios", "rate"] == pytest.approx(0.7)
    assert r.loc["android", "share"] == pytest.approx(220 / 300)
    assert r["share"].sum() == pytest.approx(1)


def table(rows):
    df = pd.DataFrame(rows, columns=["segment", "den", "num"]).set_index("segment")
    df["rate"] = df["num"] / df["den"]
    df["share"] = df["den"] / df["den"].sum()
    return df


def test_mix_rate_decomposition():
    base = table([("android", 700, 420), ("ios", 300, 210)])
    cur = table([("android", 900, 450), ("ios", 300, 210), ("web", 100, 50)])
    d = mix_rate_decomposition(base, cur)
    assert sorted(d.index) == ["android", "ios", "web"]
    assert d.loc["android", "rate_effect"] == pytest.approx(-0.07)
    assert d.loc["android", "mix_effect"] == pytest.approx((900 / 1300 - 0.7) * 0.5)
    assert d.loc["ios", "rate_effect"] == pytest.approx(0, abs=1e-12)
    assert d.loc["ios", "mix_effect"] == pytest.approx((300 / 1300 - 0.3) * 0.7)
    assert d.loc["web", "rate_effect"] == pytest.approx(0, abs=1e-12)
    assert d.loc["web", "mix_effect"] == pytest.approx(100 / 1300 * 0.5)
    assert d["total"].sum() == pytest.approx(710 / 1300 - 630 / 1000)


def test_lost_conversions():
    assert lost_conversions(1000, 0.6, 520) == pytest.approx(80)
    s = lost_conversions(pd.Series([100, 200]), 0.5, pd.Series([40, 100]))
    assert s.tolist() == pytest.approx([10, 0])


def test_flag_anomalies():
    values = [10, 11, 10, 12, 11, 10, 11, 12, 10, 11, 10, 11, 12, 11, 11, 6, 11, 18, 10, 11]
    s = pd.Series(values, index=pd.date_range("2025-08-01", periods=len(values)))
    flags = flag_anomalies(s, window=14, threshold=3.0)
    assert list(flags.index) == list(s.index)
    assert [i for i, f in enumerate(flags) if f] == [15, 17]


def test_flag_anomalies_zero_mad():
    s = pd.Series([5.0] * 20 + [100.0, 5.0])
    flags = flag_anomalies(s, window=14)
    assert [i for i, f in enumerate(flags) if f] == [20]
