"""Функции воронки на маленьком примере: тесты проходят, когда src/funnel.py написан верно."""
import pandas as pd
import pytest

from src.funnel import STEPS, funnel_by, funnel_table, weekly_conversion

ROWS = [
    # user_id, ts, step, country
    (1, "2025-06-02 10:00", "landing", "US"),
    (1, "2025-06-02 10:01", "quiz_start", "US"),
    (1, "2025-06-02 10:05", "quiz_complete", "US"),
    (1, "2025-06-02 10:06", "paywall_view", "US"),
    (1, "2025-06-02 10:07", "paywall_view", "US"),  # повторный показ пейвола
    (1, "2025-06-02 10:08", "trial_start", "US"),
    (2, "2025-06-03 09:00", "landing", "DE"),
    (2, "2025-06-03 09:02", "quiz_start", "DE"),
    (3, "2025-06-04 12:00", "landing", "US"),
    (4, "2025-06-10 08:00", "landing", "UK"),
    (4, "2025-06-10 08:03", "quiz_start", "UK"),
    (4, "2025-06-10 08:09", "quiz_complete", "US"),  # страна сменилась — сегмент остаётся UK
    (4, "2025-06-10 08:10", "paywall_view", "US"),
    (5, "2025-06-11 19:00", "landing", "DE"),
]


@pytest.fixture()
def events():
    df = pd.DataFrame(ROWS, columns=["user_id", "ts", "step", "country"])
    df["ts"] = pd.to_datetime(df["ts"])
    return df.sample(frac=1, random_state=7).reset_index(drop=True)  # порядок строк не важен


def test_funnel_table(events):
    t = funnel_table(events)
    assert list(t.index) == STEPS
    assert t["users"].tolist() == [5, 3, 2, 2, 1, 0]
    assert t["conv_from_prev"].tolist() == pytest.approx([1.0, 0.6, 2 / 3, 1.0, 0.5, 0.0])
    assert t["conv_from_start"].tolist() == pytest.approx([1.0, 0.6, 0.4, 0.4, 0.2, 0.0])


def test_funnel_table_custom_steps(events):
    t = funnel_table(events, steps=["quiz_start", "paywall_view"])
    assert list(t.index) == ["quiz_start", "paywall_view"]
    assert t["users"].tolist() == [3, 2]
    assert t["conv_from_prev"].tolist() == pytest.approx([1.0, 2 / 3])


def test_funnel_by_country(events):
    t = funnel_by(events, "country")
    assert list(t.columns) == STEPS
    assert sorted(t.index) == ["DE", "UK", "US"]
    assert t.loc["US"].tolist() == [2, 1, 1, 1, 1, 0]
    assert t.loc["DE"].tolist() == [2, 1, 0, 0, 0, 0]
    assert t.loc["UK"].tolist() == [1, 1, 1, 1, 0, 0]


def test_weekly_conversion(events):
    s = weekly_conversion(events, "landing", "paywall_view")
    assert [d.strftime("%Y-%m-%d") for d in pd.to_datetime(s.index)] == ["2025-06-02", "2025-06-09"]
    assert s.tolist() == pytest.approx([1 / 3, 1 / 2])
